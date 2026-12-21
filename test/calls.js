// Проверка «Звонок: сигнализация».
//
// Ядра приложения (core/messenger.js) в одном процессе, соединяются через Hyperswarm с местными узлами DHT:
// Алиса с двумя устройствами, Боб и Вера. Звука здесь нет: его ведёт окно, и проверяет его
// самопроверка приложения (scripts/selftest.js). Здесь — кто кому звонит, у кого звонит, с кем разговор,
// чем кончился, и что посторонний и отозванное устройство позвонить не могут.
const createTestnet = require('hyperdht/testnet')
const Protomux = require('protomux')
const c = require('compact-encoding')
const crypto = require('hypercore-crypto')
const path = require('path')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const { PROTOCOL } = require('../core/calls')
const { createSecret } = require('../core/identity')
const h = require('./helpers')

// Пределы ожидания для проверки: секунды вместо минуты
const RING_TIME = 8000
const RING_GRACE = 1500

module.exports = async function callsCheck(report) {
  const root = h.tmpRoot('calls')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret(), v: await createSecret() }

  // Ядро вместе с записью того, что оно сообщило бы окну о звонках
  const start = async (name) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name,
      call: { ringTime: RING_TIME, ringGrace: RING_GRACE }
    })
    app.seen = []
    app.signals = []
    app.on('call', (call) => app.seen.push(call))
    app.on('signal', (message) => app.signals.push(message.data))
    await app.ready()
    return app
  }
  const last = (app) => (app.seen.length === 0 ? null : app.seen[app.seen.length - 1])
  // «шаг» или «ended:причина» — чем кончилась последняя весть о звонке
  const at = (app) => {
    const call = last(app)
    return call === null ? 'тихо' : call.stage + (call.reason === null ? '' : ':' + call.reason)
  }
  const course = (app) => app.seen.map((call) => call.stage + (call.reason === null ? '' : ':' + call.reason)).join(' → ')
  const wait = (app, what, timeout = 20000) => h.until(() => at(app) === what, timeout)
  const forget = (...apps) => {
    for (const app of apps) {
      app.seen = []
      app.signals = []
    }
  }
  const refusal = async (action) => {
    try {
      await action()
      return null
    } catch (err) {
      return err.message
    }
  }
  const chatWith = async (app, address) => (await app.listChats()).find((item) => item.peer === address) || null
  // Каналы этого ядра к устройству другого ядра в чате
  const links = (app, other) => [...app.calls.links].filter((link) => link.device === other.deviceKey)
  const met = (app, other, id) => h.until(() => links(app, other).some((link) => link.chat.id === id), 30000)

  let a1 = await start('a1')
  let b = await start('b')
  const v = await start('v')
  const addressA = a1.profile().address
  const addressB = b.profile().address
  const addressV = v.profile().address

  // ---------------------------------------------------------------
  report.step('1. Пока собеседник не вошёл в чат, звонить некому')
  const created = await a1.createChat(addressB)
  const idA = created.id
  const early = await refusal(() => a1.calls.start(idA))
  report.check('ядро отказывает и объясняет почему', /не вошёл в чат/.test(early || ''), early || 'не отказало')
  const idB = (await b.acceptInvite(created.invite)).id
  await h.until(async () => ((await chatWith(b, addressA)) || {}).state === 'ready', 30000)
  await h.until(async () => (await chatWith(a1, addressB)).peerJoined, 30000)
  report.check('после входа устройства представились друг другу', (await met(a1, b, idA)) && (await met(b, a1, idB)))

  // ---------------------------------------------------------------
  report.step('2. Звонок, ответ, разговор, отбой')
  const first = a1.calls.start(idA)
  report.check('звонящий видит «звоним»', first.stage === 'calling' && first.outgoing && first.chatId === idA)
  await wait(b, 'incoming')
  const rung = last(b)
  report.check('у собеседника звонит: тот же звонок, в своём чате, входящий', rung !== null && rung.id === first.id && rung.chatId === idB && !rung.outgoing)
  report.check('звонят голосом: о видео не сказано ни у кого', first.video === false && rung !== null && rung.video === false)
  report.check('звонящий узнал, что у собеседника звонит', await wait(a1, 'ringing'))
  b.calls.accept(rung.id)
  report.check('ответили: у обоих идёт разговор', (await wait(a1, 'active')) && at(b) === 'active')

  for (let i = 0; i < 50; i++) {
    a1.calls.signal(first.id, { from: 'a', i })
    b.calls.signal(first.id, { from: 'b', i })
  }
  await h.until(() => a1.signals.length === 50 && b.signals.length === 50, 10000)
  const ordered = (list, from) => list.length === 50 && list.every((data, i) => data.from === from && data.i === i)
  report.check('сообщения окон доходят в обе стороны все и по порядку', ordered(b.signals, 'a') && ordered(a1.signals, 'b'))
  const huge = await refusal(() => a1.calls.signal(first.id, { text: 'x'.repeat(70000) }))
  report.check('слишком большое сообщение не уходит', huge !== null, huge || '')
  const twice = await refusal(() => a1.calls.start(idA))
  report.check('второй звонок во время разговора не начать', /завершите текущий/.test(twice || ''), twice || '')

  b.calls.end(first.id)
  report.check('собеседник положил трубку: звонок окончен у обоих', (await wait(a1, 'ended:hangup')) && at(b) === 'ended:hangup')
  report.check('после него звонка нет ни у кого', a1.calls.state() === null && b.calls.state() === null)
  report.note('у звонившего: ' + course(a1) + '; у ответившего: ' + course(b))
  const late = await refusal(() => b.calls.accept(first.id))
  report.check('ответить на оконченный звонок нельзя', /окончен/.test(late || ''), late || '')

  // ---------------------------------------------------------------
  report.step('3. Звонок с видео, отказ, отмена, нет ответа')
  forget(a1, b)
  let call = a1.calls.start(idA, true)
  await wait(b, 'incoming')
  report.check('звонят с видео: это знают оба', call.video === true && last(b).video === true)
  b.calls.end(call.id)
  report.check('отказ: у звонившего «отказались», у отказавшегося звонок убран', (await wait(a1, 'ended:declined')) && at(b) === 'ended:declined')

  forget(a1, b)
  call = a1.calls.start(idA)
  await wait(b, 'incoming')
  a1.calls.end(call.id)
  report.check('звонивший передумал: у собеседника пропущенный', (await wait(b, 'ended:missed')) && at(a1) === 'ended:cancelled')

  forget(a1, b)
  a1.calls.start(idA)
  report.check('никто не ответил: «не ответили» и пропущенный', (await wait(a1, 'ended:no-answer')) && (await wait(b, 'ended:missed')))

  // ---------------------------------------------------------------
  report.step('4. Встречные звонки: оба позвонили разом')
  const glare = []
  for (let i = 0; i < 5; i++) {
    forget(a1, b)
    // Алиса звонит с видео, Боб голосом: каким считать разговор, решает выбранный звонок, у обоих одинаково
    const ids = [a1.calls.start(idA, true).id, b.calls.start(idB).id].sort()
    const both = (await wait(a1, 'active')) && (await wait(b, 'active'))
    const same = last(a1).id === ids[0] && last(b).id === ids[0] && last(a1).video === last(b).video
    glare.push(both && same && last(a1).outgoing !== last(b).outgoing && last(a1).video === last(a1).outgoing)
    a1.calls.end(ids[0])
    await wait(b, 'ended:hangup')
  }
  report.check('оба попали в один и тот же разговор, 5 раз из 5', glare.every(Boolean), glare.map((ok) => (ok ? 'да' : 'нет')).join(', '))

  // ---------------------------------------------------------------
  report.step('5. Занято')
  const withV = await b.createChat(addressV)
  const idV = (await v.acceptInvite(withV.invite)).id
  await h.until(async () => ((await chatWith(v, addressB)) || {}).state === 'ready' && (await chatWith(b, addressV)).peerJoined, 30000)
  await met(v, b, idV)
  await met(b, v, withV.id)
  forget(a1, b, v)
  call = a1.calls.start(idA)
  await wait(b, 'incoming')
  b.calls.accept(call.id)
  await wait(a1, 'active')
  v.calls.start(idV)
  report.check('Вере, звонящей во время разговора, отвечено «занято»', await wait(v, 'ended:busy'))
  report.check('разговор этого не заметил', at(b) === 'active' && last(b).id === call.id && at(a1) === 'active')

  // ---------------------------------------------------------------
  report.step('6. Связь между устройствами пропала и вернулась')
  forget(a1, b)
  for (const connection of [...a1.swarm.connections]) connection.destroy()
  await h.until(() => links(a1, b).length === 0, 5000)
  a1.calls.signal(call.id, { after: 'обрыв' })
  report.check('разговор от обрыва не кончается', a1.calls.state() !== null && b.calls.state() !== null)
  const delivered = await h.until(() => b.signals.some((data) => data.after === 'обрыв'), 60000)
  report.check('сообщение, посланное без связи, дошло, когда она вернулась', delivered)
  a1.calls.end(call.id)
  await wait(b, 'ended:hangup')

  forget(a1, b)
  call = a1.calls.start(idA)
  await wait(b, 'incoming')
  await a1.swarm.destroy() // приложение звонящего пропало, ничего не сказав
  const started = Date.now()
  report.check('звонящий пропал: звонить перестаёт, звонок пропущен', await wait(b, 'ended:missed'), Math.round((Date.now() - started) / 100) / 10 + ' с')
  await a1.close()

  forget(b)
  b.calls.start(idB)
  report.check('собеседника нет в сети: «не в сети»', await wait(b, 'ended:offline'))

  forget(b)
  call = b.calls.start(idB)
  a1 = await start('a1')
  report.check('собеседник появился, пока звонят: у него звонит', (await wait(a1, 'incoming')) && last(a1).id === call.id)
  a1.calls.accept(call.id)
  await wait(b, 'active')

  // Выход из приложения во время разговора: собеседник узнаёт сразу, а не по обрыву звука
  await a1.close()
  report.check('собеседник закрыл приложение во время разговора: звонок окончен', await wait(b, 'ended:hangup', 5000))
  a1 = await start('a1')
  await met(b, a1, idB)

  // ---------------------------------------------------------------
  report.step('7. У Алисы два устройства: звонят оба')
  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  const joined = await h.until(async () => ((await chatWith(a2, addressB)) || {}).state === 'ready', 60000)
  const idA2 = joined ? (await chatWith(a2, addressB)).id : null
  report.check('второе устройство вошло в чат', joined)

  // Боб звонит, не дожидаясь, пока его база узнает о входе второго устройства: оно зазвонит, как только узнает
  forget(a1, a2, b)
  call = b.calls.start(idB, true)
  report.check('звонят оба устройства', (await wait(a1, 'incoming')) && (await wait(a2, 'incoming')))
  report.check('оба знают, что звонят с видео', last(a1).video === true && last(a2).video === true)
  a2.calls.accept(call.id)
  report.check('ответили на втором: первое замолчало, пропущенного на нём нет', (await wait(b, 'active')) && (await wait(a1, 'ended:elsewhere')))
  b.calls.signal(call.id, { hello: 1 })
  await h.until(() => a2.signals.length === 1, 5000)
  await h.sleep(300)
  report.check('сообщения окна идут только ответившему устройству', a2.signals.length === 1 && a1.signals.length === 0)
  b.calls.end(call.id)
  await wait(a2, 'ended:hangup')

  forget(a1, a2, b)
  call = b.calls.start(idB)
  await wait(a1, 'incoming')
  await wait(a2, 'incoming')
  a1.calls.end(call.id)
  report.check('отказались на первом: второе тоже замолчало', (await wait(b, 'ended:declined')) && (await wait(a2, 'ended:elsewhere')))

  forget(a1, a2, b)
  call = b.calls.start(idB)
  await wait(a1, 'incoming')
  await wait(a2, 'incoming')
  a1.calls.accept(call.id)
  a2.calls.accept(call.id)
  await wait(b, 'active')
  await h.until(() => [at(a1), at(a2)].sort().join() === 'active,ended:elsewhere', 10000)
  report.check('ответили на обоих разом: разговор с одним, другое отпущено', [at(a1), at(a2)].sort().join() === 'active,ended:elsewhere', at(a1) + ' и ' + at(a2))
  b.calls.end(call.id)
  await h.until(() => a1.calls.state() === null && a2.calls.state() === null, 10000)

  // ---------------------------------------------------------------
  report.step('8. Посторонний, у которого есть приглашение')
  // Он знает ключи чата, соединяется с обоими и открывает канал звонка. Участником чата он не числится
  forget(a1, a2, b, v)
  const heard = [] // что пришло постороннему по каналам чужого чата
  const receive = v.calls._receive
  v.calls._receive = function (link, text) {
    if (link.chat.id !== idV) heard.push({ link, message: JSON.parse(text) })
    return receive.call(this, link, text)
  }
  const spy = (await v.acceptInvite(created.invite)).id
  const reached = await h.until(() => new Set(heard.filter((item) => item.message.type === 'hello').map((item) => item.link.connection)).size >= 2, 30000)
  report.check('посторонний соединился и открыл каналы этого чата', reached && (await met(v, a1, spy)) && (await met(v, b, spy)))
  const own = await refusal(() => v.calls.start(spy))
  report.check('его собственное ядро звонить отказывается', own !== null, own || '')

  // Изменённое приложение могло бы послать что угодно: шлём мимо проверок ядра
  const fake = b4a.toString(crypto.randomBytes(16), 'hex')
  for (const link of [...links(v, a1), ...links(v, b)].filter((item) => item.chat.id === spy)) link.send({ type: 'ring', call: fake })
  await h.sleep(1500)
  report.check('и если послать звонок мимо ядра, ни у кого не звонит', a1.seen.length === 0 && b.seen.length === 0)

  call = b.calls.start(idB)
  await wait(a1, 'incoming')
  await wait(a2, 'incoming')
  a1.calls.accept(call.id)
  await wait(b, 'active')
  b.calls.signal(call.id, { secret: 1 })
  await h.until(() => a1.signals.length === 1, 5000)
  b.calls.end(call.id)
  await h.sleep(500)
  const types = [...new Set(heard.map((item) => item.message.type))]
  report.check('о чужом звонке ему не пришло ничего, только представления', types.join() === 'hello', types.join(', '))

  // Посторонний берёт представление Боба, полученное по своему соединению с Бобом, и показывает его Алисе.
  // Канал открывается заново тем же способом, что и в core/calls.js. Для сверки тем же путём проходит сам Боб
  const raw = async (app, target, chatId, proofOf) => {
    const link = links(app, target).find((item) => item.chat.id === chatId)
    const { connection } = link
    const id = link.channel.id
    const call = b4a.toString(crypto.randomBytes(16), 'hex')
    link.channel.close()
    await h.sleep(300)
    const opened = { closed: false, call }
    const channel = Protomux.from(connection).createChannel({
      protocol: PROTOCOL,
      id,
      messages: [{ encoding: c.string, onmessage: () => {} }],
      onopen: () => {
        channel.messages[0].send(JSON.stringify({ type: 'hello', proof: proofOf(connection) }))
        channel.messages[0].send(JSON.stringify({ type: 'ring', call }))
      },
      onclose: () => (opened.closed = true)
    })
    channel.open()
    await h.sleep(1500)
    return opened
  }
  const IdentityKey = require('keet-identity-key')
  const [, NS_HELLO] = crypto.namespace(PROTOCOL, 2)
  const signAs = (app, key) => (connection) => {
    const data = b4a.concat([NS_HELLO, b4a.from(key, 'hex'), connection.handshakeHash, b4a.from([connection.isInitiator ? 1 : 0])])
    return b4a.toString(IdentityKey.attestData(data, app.device.keyPair, app.device.proof), 'hex')
  }
  const chatKey = a1.chats.get(idA).record.key

  forget(a1, a2, b)
  const stolen = heard.find((item) => item.message.type === 'hello' && item.link.device === b.deviceKey).message.proof
  const replay = await raw(v, a1, spy, () => stolen)
  // Под нагрузкой (весь набор проверок разом) канал закрывается не сразу
  await h.until(() => replay.closed, 5000)
  report.check('чужое представление на другом соединении не годится: канал закрыт, не звонит', replay.closed && a1.seen.length === 0, (replay.closed ? 'закрыт' : 'открыт') + ', звонков ' + a1.seen.length)

  forget(a1, a2, b)
  const honest = await raw(b, a1, idB, signAs(b, chatKey))
  report.check('сверка: настоящий собеседник тем же путём дозванивается', !honest.closed && at(a1) === 'incoming' && last(a1).id === honest.call, at(a1))
  report.check('сборка до 0.6.0 о видео не пишет: такой звонок голосовой', last(a1).video === false)
  a1.calls.end(honest.call)
  // После опыта канал между Алисой и Бобом открыт мимо ядра Боба: пересоединяем их
  for (const connection of [...b.swarm.connections]) connection.destroy()
  await h.until(() => links(b, a1).length === 0, 5000)
  const again = (await met(b, a1, idB)) && (await met(a1, b, idA)) && (await met(b, a2, idB)) && (await met(a2, b, idA2))
  report.check('устройства снова на связи', again)

  // ---------------------------------------------------------------
  report.step('9. Отзыв устройства во время разговора')
  forget(a1, a2, b)
  call = b.calls.start(idB)
  await wait(a2, 'incoming')
  a2.calls.accept(call.id)
  await wait(b, 'active')
  await a1.revokeDevice(a2.deviceKey)
  report.check('разговор с отозванным устройством оборван у обоих', (await wait(b, 'ended:hangup', 30000)) && (await wait(a2, 'ended:hangup', 30000)))
  await h.until(() => a2.chats.get(idA2).revoked !== null, 30000)

  forget(a1, a2, b)
  const banned = await refusal(() => a2.calls.start(idA2))
  report.check('позвонить с него нельзя', /отозвано/.test(banned || ''), banned || '')
  for (const link of links(a2, b)) link.send({ type: 'ring', call: fake })
  await h.sleep(1500)
  report.check('и мимо ядра тоже: у Боба не звонит', b.seen.length === 0)
  call = b.calls.start(idB)
  await wait(a1, 'incoming')
  await h.sleep(1000)
  report.check('когда звонит Боб, звонит только первое устройство', at(a1) === 'incoming' && a2.seen.length === 0)
  a1.calls.end(call.id)
  await wait(b, 'ended:declined')

  await h.cleanup(root, [a1, a2, b, v])
  await testnet.destroy()
}
