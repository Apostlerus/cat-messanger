// Проверка «Групповой звонок: сигнализация».
//
// Ядра приложения в одном процессе, соединяются через Hyperswarm с местными узлами DHT. Алиса собирает звонок
// из своих чатов: Борис (у него два устройства), Вера, Глеб и Ольга, у которой старая сборка. Борис и Вера
// знакомы, Глеб знает только Алису. Звука здесь нет: его сводит окно, и проверяет его selftest.
const h = require('./helpers')
const { Group, MAX_PEOPLE } = require('../core/group')

// Пределы ожидания для проверки: секунды вместо минуты
const RING_TIME = 5000
const ALONE_TIME = 3000

module.exports = async function groupCheck(report) {
  const w = await h.world('group', { call: { ringTime: RING_TIME, ringGrace: 1500, aloneTime: ALONE_TIME } })

  // Ядро вместе с записью того, что оно сообщило бы окну и что пришло ему по каналам звонка
  const start = async (name, via = null) => {
    const app = via === null ? await w.start(name) : await w.pair(name, via)
    app.seen = []
    app.signals = []
    app.heard = []
    app.on('call', (call) => app.seen.push(call))
    app.on('signal', (message) => app.signals.push(message))
    const receive = app.calls._receive
    app.calls._receive = function (link, text) {
      app.heard.push({ from: link.device, text, ...JSON.parse(text) })
      return receive.call(this, link, text)
    }
    return app
  }
  const last = (app) => (app.seen.length === 0 ? null : app.seen[app.seen.length - 1])
  const at = (app) => {
    const call = last(app)
    return call === null ? 'тихо' : call.stage + (call.reason === null ? '' : ':' + call.reason)
  }
  const wait = (app, what, timeout = 20000) => h.until(() => at(app) === what, timeout)
  const forget = (...apps) => {
    for (const app of apps) {
      app.seen = []
      app.signals = []
      app.heard = []
    }
  }
  const refusal = async (action) => {
    try {
      await action()
      return ''
    } catch (err) {
      return err.message
    }
  }
  const chatWith = async (app, other) => (await app.listChats()).find((item) => item.peer === other.profile().address) || null
  const idOf = async (app, other) => (await chatWith(app, other)).id
  const links = (app, other) => [...app.calls.links].filter((link) => link.device === other.deviceKey)
  const met = (app, other) => h.until(() => links(app, other).length > 0 && links(other, app).length > 0, 30000)
  const befriend = async (one, two) => {
    const { invite } = await one.createChat(two.profile().address)
    await two.acceptInvite(invite)
    await h.until(async () => ((await chatWith(two, one)) || {}).state === 'ready' && (await chatWith(one, two)).peerJoined, 30000)
    return met(one, two)
  }
  // Кто в звонке, как это видит app: «имя:состояние», у выбывших через косую черту причина
  const who = (app) => {
    const call = app.calls.state()
    if (call === null || call.group === null) return 'нет группы'
    const names = call.group.members.map((one) => (one.me ? 'я' : one.name || 'без имени') + ':' + one.stage + (one.reason === null ? '' : '/' + one.reason))
    return names.join(' ')
  }
  const sees = (app, what, timeout = 20000) => h.until(() => who(app) === what, timeout)
  const member = (app, name) => app.calls.state().group.members.find((one) => one.name === name)
  const going = (app) => app.calls.underway()

  let a = await start('a')
  let b = await start('b')
  const c = await start('c')
  let d = await start('d')
  const o = await start('o')
  // Ольга на старой сборке: в приветствии о группах не говорит
  for (const app of [a, b, c, d]) {
    const hello = app.calls._hello
    app.calls._hello = function (link, proof, group) {
      return hello.call(this, link, proof, group && link.chat.peer !== o.identity)
    }
  }
  for (const other of [b, c, d, o]) await befriend(a, other)
  await befriend(b, c)
  await a.setName('Алиса')
  await b.setName('Борис')
  await c.setName('Вера')
  await a.renameContact(c.profile().address, 'Верунчик с работы')
  await h.until(async () => (await chatWith(a, b)).peerName === 'Борис' && (await chatWith(a, c)).peerName === 'Вера', 30000)
  const [toB, toC, toD, toO] = [await idOf(a, b), await idOf(a, c), await idOf(a, d), await idOf(a, o)]

  // ---------------------------------------------------------------
  report.step('1. Кого можно позвать')
  const reach = () => new Map(a.calls.reach().map((one) => [one.chatId, one.state]))
  report.check('видно, кто на связи и у кого старая сборка', reach().get(toB) === 'online' && reach().get(toC) === 'online' && reach().get(toO) === 'outdated', [...reach().values()].join(', '))
  report.check('без людей группу не собрать', /кого позвать/.test(await refusal(() => a.calls.gather([]))))
  const stub = { ringTime: 1e6, call: null, _peers: () => [], _tellAll() {}, _changed() {}, messenger: { identity: a.identity, profile: () => a.profile() } }
  const crowd = new Group(stub, { id: 'ab'.repeat(16) })
  stub.call = crowd
  const chat = (n) => ({ id: 'чат ' + n, peer: String(n).padStart(64, '0'), peerName: 'Гость ' + n })
  crowd.add(Array.from({ length: MAX_PEOPLE - 1 }, (_, n) => chat(n)))
  const tenth = await refusal(() => crowd.add([chat(99)]))
  report.check('больше десяти человек вместе с организатором не позвать', crowd.members().length === 10 && /не больше 10/.test(tenth), tenth)
  // Чаты 0 и 1 оказались чатами с одним человеком: его ветка остаётся одна, и место освобождается
  const guests = crowd.legs.map((leg) => leg.chat)
  crowd.moveChat(guests[0], guests[1])
  crowd.add([chat(99)])
  const numbers = crowd.members().map((one) => one.n)
  report.check('два чата с одним человеком слились: место свободно, номера у всех разные', numbers.length === 10 && new Set(numbers).size === 10, numbers.join(' '))
  crowd.finish()

  // ---------------------------------------------------------------
  report.step('2. Звонок троим: один ответил, второй думает, третий отказался')
  let call = await a.calls.gather([toB, toC, toD])
  report.check('звонит у всех троих, и это групповой звонок от Алисы', (await wait(b, 'incoming')) && (await wait(c, 'incoming')) && (await wait(d, 'incoming')) && last(b).group !== null && last(b).group.host === false)
  report.check('организатор видит, что у всех звонит', await sees(a, 'я:active Борис:ringing Вера:ringing без имени:ringing'), who(a))
  report.check('пока никто не ответил, разговора нет', last(a).stage === 'ringing')
  b.calls.accept(call.id)
  report.check('первый ответил: разговор начался', (await wait(a, 'active')) && at(b) === 'active' && at(c) === 'incoming')
  report.check('ответивший видит, кого ещё зовут', await sees(b, 'Алиса:active я:active Вера:calling без имени:calling'), who(b))
  c.calls.accept(call.id)
  d.calls.end(call.id)
  report.check('отказ виден организатору и причина тоже', await sees(a, 'я:active Борис:active Вера:active без имени:ended/declined'), who(a))
  report.check('участники отказавшегося в списке не видят', (await sees(b, 'Алиса:active я:active Вера:active')) && (await sees(c, 'Алиса:active Борис:active я:active')), who(b))

  // ---------------------------------------------------------------
  report.step('3. Что участники узнают друг о друге')
  report.check('знакомого Борис узнал: у него есть чат с Верой', member(b, 'Вера').chatId === (await idOf(b, c)))
  report.check('организатора тоже', member(b, 'Алиса').chatId === (await idOf(b, a)))
  const told = b.heard.filter((m) => m.from === a.deviceKey).map((m) => m.text).join('\n')
  report.check('подпись, которую Алиса дала Вере, никому не ушла', told.includes('Вера') && !told.includes('Верунчик'))
  const secret = (app) => [app.identity, app.profile().address]
  report.check('адресов Веры и Глеба в присланном Борису нет', ![...secret(c), ...secret(d)].some((text) => told.includes(text)))

  // ---------------------------------------------------------------
  report.step('4. Сообщения окон')
  forget(a, b, c)
  a.calls.signal(call.id, { to: 'Борису' }, member(a, 'Борис').n)
  a.calls.signal(call.id, { to: 'Вере' }, member(a, 'Вера').n)
  b.calls.signal(call.id, { from: 'Борис' })
  c.calls.signal(call.id, { from: 'Вера' })
  await h.until(() => a.signals.length === 2 && b.signals.length === 1 && c.signals.length === 1, 10000)
  report.check('от организатора каждому своё', b.signals.length === 1 && b.signals[0].data.to === 'Борису' && c.signals.length === 1 && c.signals[0].data.to === 'Вере')
  const from = new Map(a.signals.map((one) => [one.member, one.data.from]))
  report.check('организатор знает, от кого пришло', from.get(member(a, 'Борис').n) === 'Борис' && from.get(member(a, 'Вера').n) === 'Вера')

  // ---------------------------------------------------------------
  report.step('5. Вышел, вернулся, передумал отказываться')
  c.calls.end(call.id)
  report.check('один вышел: остальные разговаривают', (await sees(a, 'я:active Борис:active Вера:ended/hangup без имени:ended/declined')) && at(b) === 'active', who(a))
  report.check('вышедшему видно, что звонок идёт, но напоминать об этом не надо', going(c).length === 1 && going(c)[0].quiet === true && going(c)[0].chatId === (await idOf(c, a)))
  c.calls.join(call.id)
  report.check('он вошёл снова сам, вторым входом', (await h.until(() => member(a, 'Вера').stage === 'active', 10000)) && member(a, 'Вера').session === 2)
  report.check('список у него снова полный', await sees(c, 'Алиса:active Борис:active я:active'), who(c))
  await h.until(() => going(d).length === 1, 5000)
  d.calls.join(call.id)
  report.check('и отказавшийся может войти сам', await sees(a, 'я:active Борис:active Вера:active без имени:active'), who(a))
  report.check('добавлять людей участник не может', /только тот, кто собрал/.test(await refusal(() => b.calls.gather([toB].map(() => [...b.chats.keys()][1])))))

  // ---------------------------------------------------------------
  report.step('6. Организатор убрал человека')
  const n = member(a, '').n
  a.calls.end(call.id, 'removed', n)
  report.check('у него звонок окончен, и сказано почему', await wait(d, 'ended:removed'))
  await h.sleep(500)
  report.check('вернуться он не может', going(d).length === 0 && /окончен/.test(await refusal(() => d.calls.join(call.id))))
  for (const link of links(d, a)) link.send({ type: 'accept', call: call.id })
  await h.sleep(700)
  report.check('и мимо своего ядра тоже', (await sees(a, 'я:active Борис:active Вера:active', 1000)) && d.heard.some((m) => m.type === 'end' && m.over === true), who(a))

  // ---------------------------------------------------------------
  report.step('7. Занято и чужие звонки')
  forget(d)
  d.calls.start(await idOf(d, a))
  report.check('кто звонит организатору во время группы, слышит «занято»', (await wait(d, 'ended:busy')) && at(a) === 'active')
  await a.calls.gather([toD])
  report.check('убранного можно позвать снова', await wait(d, 'incoming'))
  d.calls.accept(call.id)
  await h.until(() => member(a, '').stage === 'active', 10000)
  report.check('занять организатора вторым звонком нельзя', /завершите текущий/.test(await refusal(() => a.calls.start(toB))))

  // ---------------------------------------------------------------
  report.step('8. Связь')
  a.calls.end(call.id, 'lost', member(a, 'Вера').n)
  report.check('окно организатора потеряло звук одного: ушёл только он', (await wait(c, 'ended:lost')) && (await sees(a, 'я:active Борис:active Вера:ended/lost без имени:active')), who(a))
  report.check('ему предлагают вернуться', (await h.until(() => going(c).length === 1, 5000)) && going(c)[0].quiet === false)
  for (const connection of [...b.swarm.connections]) connection.destroy()
  await h.until(() => links(a, b).length === 0, 5000)
  a.calls.signal(call.id, { after: 'обрыв' }, member(a, 'Борис').n)
  report.check('обрыв сигнального соединения разговора не кончает', member(a, 'Борис').stage === 'active' && at(b) === 'active')
  report.check('сообщение дошло, когда связь вернулась', await h.until(() => b.signals.some((one) => one.data.after === 'обрыв'), 60000))

  await d.swarm.destroy() // приложение пропало, ничего не сказав
  await w.stop('d')
  d = await start('d')
  report.check('приложение участника открыли заново: организатор узнал, что его нет', await h.until(() => member(a, '').stage === 'ended' && member(a, '').reason === 'lost', 30000), who(a))
  report.check('и ему предложили вернуться', await h.until(() => going(d).length === 1, 10000))

  // ---------------------------------------------------------------
  report.step('9. Организатор вышел')
  forget(a, b, c, d)
  a.calls.end(call.id)
  report.check('звонок окончен у всех', (await wait(b, 'ended:hangup')) && at(a) === 'ended:hangup')
  report.check('вернуться больше некуда', await h.until(() => [b, c, d].every((app) => going(app).length === 0), 5000))

  // ---------------------------------------------------------------
  report.step('10. Никто не ответил, не успел, не в сети')
  forget(a, b, c, d)
  call = await a.calls.gather([toB, toC])
  await wait(b, 'incoming')
  await wait(c, 'incoming')
  b.calls.end(call.id)
  c.calls.end(call.id)
  report.check('отказались все: звонка не получилось', await wait(a, 'ended:nobody'), at(a))

  await w.stop('d')
  forget(a, b, c)
  call = await a.calls.gather([toB, toC, toD])
  await wait(b, 'incoming')
  b.calls.accept(call.id)
  report.check('не успел ответить: пропущенный, но войти ещё можно', (await wait(c, 'ended:missed')) && (await h.until(() => going(c).length === 1, 5000)) && going(c)[0].quiet === false)
  report.check('организатор видит, кто не ответил, а кого не было в сети', await sees(a, 'я:active Борис:active Вера:ended/no-answer без имени:ended/offline'), who(a))
  d = await start('d')
  report.check('кто появился в сети позже, узнаёт, что звонок идёт', await h.until(() => going(d).length === 1, 30000))
  report.check('но у него не звонит', d.seen.length === 0)
  d.calls.join(call.id)
  report.check('и входит сам', await h.until(() => member(a, '').stage === 'active', 10000))
  await a.calls.gather([toC])
  report.check('не ответившего можно позвать ещё раз', (await h.until(() => c.calls.state() !== null && c.calls.state().stage === 'incoming', 10000)) && member(a, 'Вера').reason === null)
  a.calls.end(call.id, 'removed', member(a, 'Вера').n)
  report.check('передумали звать: звонить перестаёт', await wait(c, 'ended:missed'))
  report.check('и войти он не может', going(c).length === 0)

  forget(a, b, d)
  b.calls.end(call.id)
  await h.until(() => member(a, 'Борис').stage === 'ended', 5000)
  const before = at(a)
  d.calls.end(call.id)
  report.check('вышли все: звонок окончен сразу', before === 'active' && (await wait(a, 'ended:hangup', 2000)))

  // ---------------------------------------------------------------
  report.step('11. Все потеряли связь')
  forget(a, b)
  call = await a.calls.gather([toB])
  await wait(b, 'incoming')
  b.calls.accept(call.id)
  await wait(a, 'active')
  b.calls.end(call.id, 'lost')
  await h.until(() => member(a, 'Борис').stage === 'ended', 5000)
  await h.sleep(ALONE_TIME / 2)
  report.check('организатор ждёт: звонок ещё идёт', at(a) === 'active')
  b.calls.join(call.id)
  await h.until(() => member(a, 'Борис').stage === 'active', 5000)
  await h.sleep(ALONE_TIME)
  report.check('вернулись: ожидание отменено', at(a) === 'active')
  b.calls.end(call.id, 'lost')
  report.check('никто не вернулся: звонок окончен', (await wait(a, 'ended:hangup', ALONE_TIME * 2)) && (await h.until(() => going(b).length === 0, 5000)))

  // ---------------------------------------------------------------
  report.step('12. Разговор вдвоём становится группой')
  forget(a, b, c)
  call = b.calls.start(await idOf(b, a)) // звонил Борис, а людей добавит Алиса
  await wait(a, 'incoming')
  a.calls.accept(call.id)
  await wait(b, 'active')
  report.check('добавить можно: собеседник группы умеет', a.calls.state().canGroup === true && b.calls.state().canGroup === true)
  await a.calls.gather([toC])
  report.check('просят о том же ещё раз, если ответ пропал: согласие в силе', await (async () => {
    b.heard = []
    a.heard = []
    for (const link of links(a, b)) link.send({ type: 'host', call: call.id })
    return h.until(() => b.heard.some((m) => m.type === 'host') && [...b.calls.links].length > 0 && b.calls.call.people !== null, 3000)
  })())
  report.check('номер звонка прежний, разговор не прерывался', a.calls.state().id === call.id && b.seen.every((one) => one.stage !== 'ended') && at(b) === 'active')
  report.check('Борис теперь участник, а Вере звонят', (await sees(b, 'Алиса:active я:active Вера:calling')) && (await wait(c, 'incoming')), who(b))
  c.calls.accept(call.id)
  report.check('все в одном звонке', (await sees(a, 'я:active Борис:active Вера:active')) && (await sees(c, 'Алиса:active Борис:active я:active')), who(c))
  a.calls.end(call.id)
  await wait(b, 'ended:hangup')
  await wait(c, 'ended:hangup')

  const outcomes = []
  const borisToC = await idOf(b, c)
  for (let i = 0; i < 5; i++) {
    forget(a, b, c)
    call = a.calls.start(toB)
    await wait(b, 'incoming')
    b.calls.accept(call.id)
    await wait(a, 'active')
    const [one, two] = await Promise.all([refusal(() => a.calls.gather([toC])), refusal(() => b.calls.gather([borisToC]))])
    await h.until(() => [a, b].filter((app) => app.calls.state().group !== null).length === 2, 5000)
    const hosts = [a, b].filter((app) => app.calls.state().group.host)
    outcomes.push(hosts.length === 1 && (one === '') !== (two === '') && /сам собирает/.test(one + two))
    hosts[0].calls.end(call.id)
    await h.until(() => [a, b, c].every((app) => app.calls.state() === null && going(app).length === 0), 10000)
  }
  report.check('оба добавляют людей разом: организатор один, 5 раз из 5', outcomes.every(Boolean), outcomes.map((ok) => (ok ? 'да' : 'нет')).join(', '))

  // ---------------------------------------------------------------
  report.step('13. Старая сборка')
  forget(a, b, o)
  call = await a.calls.gather([toB, toO])
  report.check('о ней сказано сразу, остальным звонят', (await h.until(() => a.calls.state().group.members.some((one) => one.chatId === toO && one.reason === 'outdated'), 2000)) && (await wait(b, 'incoming')))
  b.calls.accept(call.id)
  await wait(a, 'active')
  await h.sleep(500)
  const extra = o.heard.map((m) => m.type).filter((type) => type !== 'hello' && type !== 'end')
  report.check('самой ей не пришло ничего: ни звонка, ни приглашения', extra.length === 0 && o.seen.length === 0, extra.join(', '))
  a.calls.end(call.id)
  await wait(b, 'ended:hangup')
  forget(a, o)
  call = a.calls.start(toO)
  await wait(o, 'incoming')
  o.calls.accept(call.id)
  await wait(a, 'active')
  report.check('разговор вдвоём с ней группой не сделать', a.calls.state().canGroup === false && /старая версия/.test(await refusal(() => a.calls.gather([toB]))) && at(a) === 'active')
  a.calls.end(call.id)
  await wait(o, 'ended:hangup')

  // ---------------------------------------------------------------
  report.step('14. Два устройства одного человека')
  const b2 = await start('b2', b)
  await h.until(async () => ((await chatWith(b2, a)) || {}).state === 'ready', 60000)
  await met(a, b2)
  await h.until(() => a.chats.get(toB).stateOf(b2.deviceKey) === 'active', 30000)
  forget(a, b, b2)
  call = await a.calls.gather([toB, toC])
  report.check('звонят оба', (await wait(b, 'incoming')) && (await wait(b2, 'incoming')))
  b2.calls.accept(call.id)
  report.check('ответили на втором: первое замолчало, в списке человек один', (await wait(b, 'ended:elsewhere')) && (await h.until(() => a.calls.state().group.members.length === 3, 1000)) && going(b).length === 0)
  b2.calls.end(call.id, 'lost')
  report.check('второе потеряло связь: войти можно и с первого', await h.until(() => going(b).length === 1 && going(b2).length === 1, 10000))
  b.calls.join(call.id)
  await h.until(() => member(a, 'Борис').stage === 'active', 10000)
  report.check('вошли с первого: второму больше не предлагают', await h.until(() => going(b2).length === 0, 5000))
  await b.revokeDevice(b2.deviceKey)
  report.check('отзыв другого устройства разговора не касается', member(a, 'Борис').stage === 'active')

  forget(a)
  const started = Date.now()
  await w.stop('a')
  report.check('организатор закрыл приложение: звонок окончен у всех сразу', (await wait(b, 'ended:hangup', 5000)) && Date.now() - started < 8000)
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}
