// Проверка «Второе устройство через Hyperswarm».
//
// Ядра приложения (core/messenger.js) в одном процессе: два устройства Алисы, Боб и Вера.
// Соединяются через Hyperswarm с местными узлами DHT, как в test/messenger.js.
//
// Что проверяется: подключённое устройство видит те же чаты и прежнюю переписку, работает
// без первого, а чат, появившийся на одном устройстве, сам появляется на другом.
// Отдельно — что бывает, если первое устройство выключили слишком рано (функция early).
const createTestnet = require('hyperdht/testnet')
const Corestore = require('corestore')
const crypto = require('hypercore-crypto')
const path = require('path')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const chat = require('../core/chat')
const { nudge, within } = require('../core/base')
const { createSecret, openSecret } = require('../core/identity')
const { openVault } = require('../core/vault')
const { encodeAddress } = require('../core/codec')
const h = require('./helpers')

const feed = async (app, id) => (await app.readFeed(id)).entries
const texts = async (app, id) => (await feed(app, id)).map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
const chatWith = async (app, address) => (await app.listChats()).find((c) => c.peer === address) || null
const deviceOf = async (app, key) => (await app.listDevices()).devices.find((d) => d.device === key)
const strangerAddress = () => encodeAddress(crypto.randomBytes(32))
const ticks = (list) => list.map((m) => (m.fixed ? '✓✓' : '✓')).join(' ')

// Пояснение к проверке «закрепилось», если она не прошла: кто отстал — база чата или лента устройства.
// База: голоса не сошлись. Лента: база закрепила, а лента этого не учла
async function whyNotFixed(app, id) {
  const base = app.chats.get(id).base
  const core = base.view.core
  return (
    'лента: ' + ticks(await feed(app, id)) + '; база: ' + ticks(await chat.messages(base)) +
    '; закреплённая длина вида ' + core.signedLength + ' из ' + core.length + '; голосующих ' + base.linearizer.indexers.length
  )
}

// Ядро приложения с именем name: своя папка данных, общие местные узлы DHT
const create = (root, testnet, secrets, name) =>
  new Messenger({
    storage: path.join(root, name),
    secret: secrets[name],
    bootstrap: testnet.bootstrap,
    ackInterval: 100,
    deviceName: name
  })

async function scenario(report) {
  const root = h.tmpRoot('multi')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret(), c: await createSecret() }

  const start = async (name) => {
    const app = create(root, testnet, secrets, name)
    await app.ready()
    return app
  }

  // ---------------------------------------------------------------
  report.step('1. У Алисы одно устройство; она переписывается с Бобом')
  let a1 = await start('a1')
  let b = await start('b')
  const addressA = a1.profile().address
  const addressB = b.profile().address
  const created = await a1.createChat(addressB)
  const atB = await b.acceptInvite(created.invite)
  await h.until(async () => (await chatWith(b, addressA)) !== null && (await chatWith(b, addressA)).state === 'ready', 30000)
  await a1.send(created.id, 'старое 1')
  await h.until(async () => (await feed(b, atB.id)).length === 1)
  await b.send(atB.id, 'старое 2')
  await h.until(async () => (await feed(a1, created.id)).length === 2)
  await a1.send(created.id, 'старое 3')
  const settled = await h.until(async () => {
    const list = await feed(a1, created.id)
    return list.length === 3 && list.every((m) => m.fixed)
  })
  report.check('переписка из трёх сообщений закреплена', settled)

  // ---------------------------------------------------------------
  report.step('2. Сопряжение: новое устройство получает ответ от первого')
  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  report.check('адрес у второго устройства тот же', a2.profile().address === addressA)
  report.check('ключ устройства у него свой', a2.profile().device !== a1.profile().device)

  // ---------------------------------------------------------------
  report.step('3. Второе устройство видит те же чаты и прежнюю переписку')
  const appeared = await h.until(async () => {
    const chat = await chatWith(a2, addressB)
    return chat !== null && chat.state === 'ready'
  }, 30000)
  report.check('чат с Бобом появился сам, писать в него можно', appeared)
  const id2 = ((await chatWith(a2, addressB)) || {}).id
  await h.until(async () => (await feed(a2, id2)).length === 3)
  const old = await feed(a2, id2)
  report.check(
    'прежняя переписка на месте, в общем порядке базы',
    old.map((m) => m.text).join('|') === 'старое 1|старое 2|старое 3',
    (await texts(a2, id2)).join('  /  ')
  )
  report.check('написанное с первого устройства показано как своё', old.map((m) => m.mine).join() === 'true,false,true')
  report.check('она помечена как история, опоздавших в ней нет', old.every((m) => m.history && !m.late))
  report.check('у первого устройства те же сообщения историей не считаются', (await feed(a1, created.id)).every((m) => !m.history))

  // ---------------------------------------------------------------
  report.step('4. Список устройств')
  const both = await h.until(async () => {
    const list = (await a1.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.chats.every((c) => c.state === 'active'))
  }, 30000)
  report.check('первое устройство видит оба; вход второго закреплён в личной базе и в чате', both)
  const list = (await a1.listDevices()).devices
  report.check('своё устройство стоит первым и помечено', list[0].current === true && list[0].device === a1.profile().device)
  report.check('у устройств есть имена', list[0].name === 'a1' && list[1].name === 'a2', list.map((d) => d.name).join(', '))
  report.check('у обоих есть отметка «в сети»', list.every((d) => d.seen !== null))
  report.check('никто не отозван и не молчит', list.every((d) => d.revoke === null && !d.silent))
  await a2.renameDevice('Телефон')
  const renamed = await h.until(async () => (await a1.listDevices()).devices.some((d) => d.name === 'Телефон'))
  report.check('устройство переименовало себя, первое это видит', renamed && a2.profile().deviceName === 'Телефон')

  // ---------------------------------------------------------------
  report.step('5. Первое устройство выключено: второе работает без него')
  // Выключаем в спокойный миг: последние записи первого устройства дошли до остальных.
  // Что бывает в неспокойный, проверяет шаг 15
  await h.calmChat([[a1, created.id], [a2, id2], [b, atB.id]])
  await a1.close()
  await a2.send(id2, 'со второго, без первого')
  const reached = await h.until(async () => (await texts(b, atB.id)).includes('он: со второго, без первого'), 30000)
  report.check('сообщение второго устройства дошло до Боба', reached)
  const fixed = await h.until(async () => (await feed(a2, id2)).every((m) => m.fixed), 30000)
  report.check('и закрепилось: большинство — второе устройство и устройство Боба', fixed, fixed ? '' : await whyNotFixed(a2, id2))
  await b.send(atB.id, 'ответ второму')
  const answered = await h.until(async () => (await texts(a2, id2)).includes('он: ответ второму'), 30000)
  report.check('ответ Боба пришёл на второе устройство', answered)

  // ---------------------------------------------------------------
  report.step('6. Первое устройство вернулось')
  a1 = await start('a1')
  await h.until(async () => (await feed(a1, created.id)).length === 5, 30000)
  report.check(
    'пропущенное встало в конец его ленты, прочитанное не сдвинулось',
    (await texts(a1, created.id)).join('|') === 'я: старое 1|он: старое 2|я: старое 3|я: со второго, без первого|он: ответ второму',
    (await texts(a1, created.id)).join('  /  ')
  )

  // ---------------------------------------------------------------
  report.step('7. Чат, появившийся на одном устройстве, сам появляется на другом')
  const stranger1 = strangerAddress()
  await a1.createChat(stranger1)
  const onSecond = await h.until(async () => {
    const chat = await chatWith(a2, stranger1)
    return chat !== null && chat.state === 'ready'
  }, 30000)
  report.check('созданный на первом — появился на втором, писать можно', onSecond)

  const stranger2 = strangerAddress()
  await a2.createChat(stranger2)
  const onFirst = await h.until(async () => {
    const chat = await chatWith(a1, stranger2)
    return chat !== null && chat.state === 'ready'
  }, 30000)
  report.check('созданный на втором — появился на первом', onFirst)

  const c = await start('c')
  const addressC = c.profile().address
  const fromC = await c.createChat(addressA)
  await c.send(fromC.id, 'привет от Веры')
  await a2.acceptInvite(fromC.invite)
  const invited = await h.until(async () => {
    const chat = await chatWith(a1, addressC)
    return chat !== null && chat.state === 'ready' && (await texts(a1, chat.id)).includes('он: привет от Веры')
  }, 30000)
  report.check('принятый по приглашению на втором — появился на первом вместе с перепиской', invited)
  report.check('чатов на обоих устройствах поровну: четыре', (await a1.listChats()).length === 4 && (await a2.listChats()).length === 4)
  const again = await a1.createChat(addressB)
  report.check('повторное создание чата с Бобом на любом устройстве возвращает прежний', again.existing === true && again.id === created.id)

  // ---------------------------------------------------------------
  report.step('8. Перезапуск второго устройства')
  const before = JSON.stringify(await feed(a2, id2))
  await a2.close()
  a2 = await start('a2')
  report.check('личность и чаты на месте', a2.profile().address === addressA && (await a2.listChats()).length === 4)
  report.check('лента та же, история осталась историей', JSON.stringify(await feed(a2, id2)) === before)

  // ---------------------------------------------------------------
  report.step('9. Собеседника нет в сети: порядок закрепляют два своих устройства')
  const allFixed = async (app, id) => (await feed(app, id)).every((m) => m.fixed)
  await h.until(async () => (await feed(a2, id2)).length === 5 && (await allFixed(a2, id2)) && (await allFixed(a1, created.id)), 30000)
  await h.calmChat([[a1, created.id], [a2, id2], [b, atB.id]])
  await b.close()
  await a1.send(created.id, 'без Боба')
  const withoutPeer = await h.until(async () => {
    const list = await feed(a1, created.id)
    return list[list.length - 1].text === 'без Боба' && list[list.length - 1].fixed
  }, 30000)
  report.check('сообщение закреплено, хотя Боба нет в сети: голосов три, два из них свои', withoutPeer)
  const onSecondToo = await h.until(async () => {
    const list = await feed(a2, id2)
    return list[list.length - 1].text === 'без Боба' && list[list.length - 1].fixed
  }, 30000)
  report.check('у второго устройства оно тоже закреплено', onSecondToo)
  b = await start('b')
  const late = await h.until(async () => (await texts(b, atB.id)).includes('он: без Боба'), 30000)
  report.check('Боб получил его, когда вернулся: закреплено не значит «собеседник получил»', late)

  await a1.close()
  await a2.close()
  await b.close()
  await c.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}

// -------------------------------------------------------------------------
// Первое устройство выключили слишком рано. Случаев два: второе устройство ещё не получило
// список чатов; получило и вошло в чат, но его вход не закреплён.
async function early(report) {
  const root = h.tmpRoot('multi-early')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret() }
  const start = async (name) => {
    const app = create(root, testnet, secrets, name)
    await app.ready()
    return app
  }
  // Не зависло ли действие: true, если уложилось в срок
  const inTime = (promise, ms = 20000) => Promise.race([promise.then(() => true), h.sleep(ms).then(() => false)])

  let a1 = await start('a1')
  let b = await start('b')
  const addressA = a1.profile().address
  const addressB = b.profile().address
  const created = await a1.createChat(addressB)
  const atB = await b.acceptInvite(created.invite)
  await h.until(async () => ((await chatWith(b, addressA)) || {}).state === 'ready', 30000)
  await a1.send(created.id, 'до второго устройства')
  await h.until(async () => {
    const list = await feed(a1, created.id)
    return list.length === 1 && list[0].fixed
  }, 30000)

  // ---------------------------------------------------------------
  report.step('10. Первое устройство закрыли сразу после ответа: второе списка чатов не получило')
  // Последний голос Боба должен дойти до первого. Иначе в шаге 12 первое проголосует, не видя его, голоса разойдутся,
  // и закрепить без первого станет нечем (см. шаг 15)
  await h.calmChat([[a1, created.id], [b, atB.id]])
  secrets.a2 = h.pairWith(a1)
  await a1.close()
  let a2 = create(root, testnet, secrets, 'a2')
  report.check('второе устройство запускается и без первого', await inTime(a2.ready()))
  await h.sleep(3000)
  report.check('адрес у него уже тот же', a2.profile().address === addressA)
  report.check(
    'чатов у него нет, и ядро говорит почему: личная база ещё не получена',
    (await a2.listChats()).length === 0 && a2.profile().accountReady === false
  )
  let own = await a2.listDevices()
  report.check('списка устройств тоже нет, по той же причине', own.accountReady === false && own.devices.length === 0)
  report.check('у первого устройства человека такого состояния не бывает', b.profile().accountReady === true)
  report.note('Боб в это время в сети, но помочь не может: личная база ходит только между своими устройствами')
  await a2.close()
  a2 = create(root, testnet, secrets, 'a2')
  report.check('после перезапуска оно запускается и ждёт дальше', (await inTime(a2.ready())) && a2.profile().accountReady === false)

  // ---------------------------------------------------------------
  report.step('11. Первое устройство вернулось, собеседника нет: второе вошло в чат, вход пока не закреплён')
  await b.close()
  a1 = await start('a1')
  const got = await h.until(async () => ((await chatWith(a2, addressB)) || {}).state === 'ready', 30000)
  report.check('второе устройство получило список чатов и вошло в чат', got && a2.profile().accountReady === true)
  const id2 = ((await chatWith(a2, addressB)) || {}).id
  const history = await h.until(async () => (await texts(a2, id2)).join('|') === 'я: до второго устройства', 30000)
  report.check('прежняя переписка у него есть', history)
  const dev2 = a2.profile().device
  await h.until(async () => {
    const d = await deviceOf(a1, dev2)
    return d !== undefined && d.account === 'active' && d.chats.length === 1 && d.chats[0].state !== 'absent'
  }, 30000)
  await h.sleep(3000)
  let d = await deviceOf(a1, dev2)
  report.check('в личной базе его вход закреплён: там голосует одно первое устройство', d.account === 'active', d.account)
  report.check('в чате с Бобом — нет: нужен голос Боба, а его нет в сети', d.chats[0].state === 'joining', d.chats[0].state)

  // ---------------------------------------------------------------
  report.step('12. Первое устройство выключили, пришёл Боб: вход закрепился без первого')
  await h.calmChat([[a1, created.id], [a2, id2]])
  await a1.close()
  b = await start('b')
  report.check('второе устройство пишет, запись не зависает', await inTime(a2.send(id2, 'со второго, первое выключено')))
  const reached = await h.until(async () => (await texts(b, atB.id)).includes('он: со второго, первое выключено'), 30000)
  report.check('Боб сообщение получил: справку второго устройства он проверил сам, без первого', reached)
  report.check('Боб отвечает, запись не зависает', await inTime(b.send(atB.id, 'ответ Боба')))
  const answered = await h.until(async () => (await texts(a2, id2)).includes('он: ответ Боба'), 30000)
  report.check('ответ Боба пришёл на второе устройство', answered)
  const joined = await h.until(async () => {
    const mine = (await a2.listDevices()).devices.find((x) => x.current)
    return mine !== undefined && mine.chats[0].state === 'active'
  }, 30000)
  report.check('вход второго устройства закреплён без первого: первое отдало голос до выключения, Боб — после', joined)
  const settled = await h.until(async () => {
    const lists = [await feed(a2, id2), await feed(b, atB.id)]
    return lists.every((list) => list.length === 3 && list.every((m) => m.fixed))
  }, 30000)
  report.check('сообщения закреплены у второго устройства и у Боба: голосуют уже трое, в сети двое', settled)

  // ---------------------------------------------------------------
  report.step('13. Первое устройство вернулось')
  a1 = await start('a1')
  const caughtUp = await h.until(async () => {
    const list = await feed(a1, created.id)
    return list.length === 3 && list.every((m) => m.fixed)
  }, 30000)
  report.check('оно получило написанное без него, всё закреплено', caughtUp, (await texts(a1, created.id)).join('  /  '))
  d = await deviceOf(a1, dev2)
  report.check('и видит второе устройство принятым в чате', d !== undefined && d.chats[0].state === 'active')

  await a1.close()
  await a2.close()
  await b.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}

// -------------------------------------------------------------------------
// То же, но первое устройство входа второго не увидело вовсе. В приложении это окно в секунды,
// поэтому случай собран на модели без сети: связи между устройствами ставятся и рвутся точно.
async function unseen(report) {
  report.step('14. Первое устройство выключили раньше, чем оно увидело вход второго (модель без сети)')
  const root = h.tmpRoot('multi-unseen')
  const closables = []
  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const k1 = alice.device
  const k2 = h.secondDevice(k1)
  const dev2 = b4a.toString(k2.keyPair.publicKey, 'hex')
  const encryptionKey = crypto.randomBytes(32)
  const open = async (name, key) => {
    const store = await h.makeStore(root, name)
    const base = await chat.openChat(store, { key, encryptionKey, ackInterval: 100 })
    closables.push(base, store)
    return base
  }
  const fresh = async (base) => (await chat.messages(base)).filter((m) => m.text !== 'до второго устройства')
  const stateAt = async (base) => chat.deviceState(await chat.devices(base), dev2)

  // Чат Алисы и Боба, по одному устройству у каждого; первое сообщение закреплено
  const x1 = await open('x1', null)
  await x1.append(chat.ops.init(x1, k1))
  await x1.append(chat.ops.addMember(bob.identityPublicKey))
  const xb = await open('xb', x1.key)
  const unlink = h.link(x1, xb)
  await h.settle([x1, xb])
  await chat.join(xb, bob.device)
  await h.settle([x1, xb])
  await x1.append(chat.ops.msg('до второго устройства'))
  await h.until(async () => (await chat.messages(xb)).length === 1 && (await chat.messages(xb))[0].fixed)

  // Первое устройство ушло. Второе получает чат от Боба и входит при нём
  unlink()
  const x2 = await open('x2', x1.key)
  h.link(xb, x2)
  await h.settle([xb, x2])
  await chat.join(x2, k2)
  const writable = await h.until(() => x2.writable === true)
  report.check('второе устройство вошло в чат при одном Бобе', writable)
  await x2.append(chat.ops.msg('со второго'))
  const reached = await h.until(async () => (await fresh(xb)).some((m) => m.text === 'со второго'))
  report.check('Боб его сообщение получил', reached)
  await xb.append(chat.ops.msg('ответ Боба'))
  const answered = await h.until(async () => (await fresh(x2)).some((m) => m.text === 'ответ Боба'))
  report.check('ответ Боба до второго устройства дошёл', answered)
  await h.sleep(3000)
  const at2 = await fresh(x2)
  const atBob = await fresh(xb)
  report.check(
    'но ничего не закреплено: голосуют первое устройство и Боб, а первое входа не видело',
    at2.length === 2 && at2.every((m) => !m.fixed) && atBob.length === 2 && atBob.every((m) => !m.fixed),
    at2.map((m) => m.text + (m.fixed ? ' ✓✓' : ' ✓')).join(', ')
  )
  report.check('вход второго устройства тоже не закреплён', (await stateAt(xb)) === 'joining', await stateAt(xb))

  // Первое устройство вернулось
  h.link(x1, xb)
  const settled = await h.until(async () => {
    const lists = [await chat.messages(x1), await chat.messages(xb), await chat.messages(x2)]
    return lists.every((list) => list.length === 3 && list.every((m) => m.fixed))
  }, 20000)
  report.check('первое устройство вернулось: все сообщения закреплены у всех троих', settled)
  report.check('вход второго устройства закреплён, оно голосует', (await stateAt(x1)) === 'active' && x2.isIndexer === true, await stateAt(x1))

  await h.cleanup(root, closables)
}

// -------------------------------------------------------------------------
// Редкая остановка голосования. Так однажды не прошёл шаг 5: первое устройство выключили в миг,
// когда его последняя запись дошла до Боба, но не до второго устройства, а оставшиеся двое отдали
// голоса одновременно. Autobase 7.28.2 после этого считает дальнейшие голоса ненужными, хотя
// сообщение не закреплено. Случай собран на модели без сети: голоса не идут сами (ackInterval: 0),
// каждое устройство отдаёт голос, когда его просят (base.ack()), а нужна ли запись, решает Autobase.
//   tail        последняя запись первого устройства дошла до Боба, но не до второго устройства
//   together    второе устройство и Боб голосуют одновременно, не видя голоса друг друга
//   exit        чем выходить, если голосование остановилось: 'reply' — Боб пишет ответ,
//               'return' — возвращается первое устройство,
//               'nudge' — толчки из core/base.js, которыми приложение снимает такую остановку само
async function stalled({ tail, together, exit }) {
  const root = h.tmpRoot('multi-stall')
  const closables = []
  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const k1 = alice.device
  const k2 = h.secondDevice(k1)
  const encryptionKey = crypto.randomBytes(32)
  // Устройства связаны внутри одного процесса: сходятся за миллисекунды, ждать подолгу незачем
  const fast = { quiet: 2, pause: 30 }
  const open = async (name, key) => {
    const store = await h.makeStore(root, name)
    const base = await chat.openChat(store, { key, encryptionKey, ackInterval: 0 })
    closables.push(base, store)
    return base
  }
  // Просит устройства по очереди отдать голос, пока хоть одно что-то записывает
  const vote = async (bases) => {
    for (let round = 0; round < 40; round++) {
      let wrote = false
      for (const base of bases) {
        const before = base.local.length
        await base.ack()
        if (base.local.length !== before) wrote = true
        await h.settle(bases, fast)
      }
      if (!wrote) return
    }
  }
  const allFixed = async (bases, count) => {
    for (const base of bases) {
      const list = await chat.messages(base)
      if (list.length !== count || !list.every((m) => m.fixed)) return false
    }
    return true
  }

  // Чат Алисы и Боба, у Алисы два устройства: голосуют трое, первое сообщение закреплено
  const x1 = await open('x1', null)
  await x1.append(chat.ops.init(x1, k1))
  await x1.append(chat.ops.addMember(bob.identityPublicKey))
  const xb = await open('xb', x1.key)
  const cut1b = h.link(x1, xb)
  await h.settle([x1, xb], fast)
  await chat.join(xb, bob.device)
  await vote([x1, xb])
  const x2 = await open('x2', x1.key)
  const cut12 = h.link(x1, x2)
  let cutb2 = h.link(xb, x2)
  await h.settle([x1, xb, x2], fast)
  await chat.join(x2, k2)
  await vote([x1, xb, x2])
  await x1.append(chat.ops.msg('до'))
  await vote([x1, xb, x2])
  const out = { prepared: [x1, xb, x2].every((base) => base.linearizer.indexers.length === 3) && (await allFixed([x1, xb, x2], 1)) }

  // Первое устройство уходит. Перед уходом оно, возможно, пишет запись, которую получает только Боб
  cut12()
  cutb2()
  if (tail) {
    await x1.append(null) // голос без содержания, как пишет сам Autobase
    await h.settle([x1, xb], fast)
  }
  cut1b()

  // Второе устройство пишет сообщение, Боб его получает
  await x2.append(chat.ops.msg('со второго'))
  cutb2 = h.link(xb, x2)
  await h.settle([xb, x2], fast)

  if (together) {
    cutb2()
    const before = [x2.local.length, xb.local.length]
    await x2.ack()
    await xb.ack()
    out.both = x2.local.length - before[0] === 1 && xb.local.length - before[1] === 1
    cutb2 = h.link(xb, x2)
    await h.settle([xb, x2], fast)
  }

  // Дальше голосуют по очереди, пока Autobase считает голоса нужными
  await vote([x2, xb])
  out.fixed = await allFixed([x2, xb], 2)
  out.ticks = ticks(await chat.messages(x2))

  if (!out.fixed && exit === 'reply') {
    await xb.append(chat.ops.msg('ответ Боба'))
    await h.settle([xb, x2], fast)
    await vote([x2, xb])
    out.after = await allFixed([x2, xb], 3)
  }
  if (!out.fixed && exit === 'return') {
    h.link(x1, xb)
    h.link(x1, x2)
    await h.settle([x1, xb, x2], fast)
    await vote([x1, xb, x2])
    out.after = await allFixed([x1, xb, x2], 2)
  }

  if (!out.fixed && exit === 'nudge') {
    for (let i = 0; i < 4 && !(await allFixed([x2, xb], 2)); i++) {
      await nudge([x2, xb][i % 2])
      await h.settle([xb, x2], fast)
      await vote([x2, xb])
    }
    out.after = await allFixed([x2, xb], 2)
  }

  await h.cleanup(root, closables)
  return out
}

async function stall(report) {
  report.step('15. Первое устройство выключили в неудачный миг: голосование останавливается (модель без сети)')
  const calm = await stalled({ tail: false, together: true })
  report.check('первое устройство ушло тихо, двоих попросили проголосовать одновременно: сообщение закреплено', calm.prepared && calm.fixed, calm.ticks)
  const inTurn = await stalled({ tail: true, together: false })
  report.check(
    'последняя запись первого дошла до Боба, но не до второго; двое голосуют по очереди: закреплено',
    inTurn.prepared && inTurn.fixed,
    inTurn.ticks
  )
  const stuck = await stalled({ tail: true, together: true, exit: 'reply' })
  report.check('оба условия вместе: последняя запись первого не дошла до второго, и двое проголосовали одновременно', stuck.prepared && stuck.both === true)
  report.check(
    'сообщение не закреплено, хотя в сети двое из трёх, и Autobase сам больше не голосует',
    stuck.fixed === false,
    stuck.ticks
  )
  report.check('следующее сообщение в чате (ответ Боба) закрепляет и себя, и застрявшее', stuck.after === true)
  const pushed = await stalled({ tail: true, together: true, exit: 'nudge' })
  report.check('толчки от оставшихся двоих закрепляют без нового сообщения и без первого устройства', pushed.fixed === false && pushed.after === true)
  const back = await stalled({ tail: true, together: true, exit: 'return' })
  report.check('то же без нового сообщения: вернулось первое устройство — всё закреплено у всех троих', back.fixed === false && back.after === true)
}

// Второе устройство догнало личную базу разом, а связь пропала раньше, чем оно её скачало. Поймать этот миг трудно, поэтому
// записи стираем сами, пока Kot закрыт
async function partial(report) {
  report.step('16. Личная база дошла до второго устройства не вся, а первое выключено')
  const w = await h.world('multi-partial')
  const a1 = await w.start('a1')
  const b = await w.start('b')
  const { id } = await a1.createChat(b.profile().address)
  await a1.send(id, 'привет')
  const a2 = await w.pair('a2', a1)
  await h.until(async () => (await a2.listChats()).length === 1)
  await h.until(() => a2.snapshot.chats.length === 1)
  const here = (await a2.listChats())[0].id
  await h.until(async () => (await texts(a2, here)).includes('я: привет'))
  const { key } = a2.keyring.base.view.core
  await w.stop('a2', 'a1', 'b')

  const { cores, local } = await openVault(path.join(w.root, 'a2'), openSecret(w.secrets.a2).storageKey)
  const store = new Corestore(cores)
  const core = store.get({ key })
  await core.ready()
  await core.clear(0, core.length)
  const gone = !(await core.has(0))
  await core.close()
  await local.close()
  await store.close()

  // Уложилось ли: запуск и выход ждут личную базу по пять секунд
  const intime = (work) => within(work.then(() => true), 15000).then((done) => done === true)
  const starting = w.start('a2')
  report.check('Kot запускается без неё', gone && (await intime(starting)))
  const app = await starting
  report.check('чаты и сообщения на месте', (await app.listChats()).length === 1 && (await texts(app, here)).includes('я: привет'))
  report.check('список устройств отвечает и без неё: вместе с ним окно ждёт профиль', await intime(app.listDevices()))
  report.check('и закрывается', await intime(w.stop('a2')))

  const again = w.start('a2')
  await w.start('a1')
  await h.until(async () => (await again).profile().accountReady, 30000).catch(() => {})
  report.check('первое вернулось: личная база дочиталась', (await again).profile().accountReady && (await (await again).listDevices()).devices.length === 2)
  await w.end()
}

module.exports = async function multiCheck(report) {
  await scenario(report)
  await early(report)
  await unseen(report)
  await stall(report)
  await partial(report)
}
