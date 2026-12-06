// Проверка «Отзыв устройства».
//
// Первая часть — ядра приложения (core/messenger.js) через Hyperswarm: два устройства Алисы и Боб.
// Отзыв подтверждается в каждой базе отдельно, большинством её голосующих устройств. Поэтому
// сценарий идёт от худшего случая к лучшему: большинства нет нигде, большинство есть в одном чате,
// большинство есть везде.
//
// Вторая часть — модель без сети: чего отзыв не закрывает. Эти проверки фиксируют известные дыры,
// чтобы они были подтверждены опытом, а не рассуждением (см. «Открытые вопросы» в docs/decisions.md).
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const path = require('path')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const chat = require('../core/chat')
const account = require('../core/account')
const { createSecret, createPairing, pairingRequest } = require('../core/identity')
const { encodeAddress } = require('../core/codec')
const h = require('./helpers')

async function scenario(report) {
  const root = h.tmpRoot('revoke')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret() }

  const start = async (name) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name
    })
    await app.ready()
    return app
  }
  const texts = async (app, id) => (await app.readFeed(id)).entries.map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
  const chatWith = async (app, address) => (await app.listChats()).find((c) => c.peer === address) || null
  const deviceOf = async (app, key) => (await app.listDevices()).devices.find((d) => d.device === key)
  const inChat = (device, id) => device.chats.find((c) => c.id === id).state
  const refused = async (fn) => {
    try {
      await fn()
      return null
    } catch (err) {
      return err.message
    }
  }

  // ---------------------------------------------------------------
  report.step('1. Два устройства Алисы и Боб; у Алисы два чата')
  let a1 = await start('a1')
  let b = await start('b')
  const addressA = a1.profile().address
  const addressB = b.profile().address
  const withBob = (await a1.createChat(addressB)).id
  await b.acceptInvite(await a1.getInvite(withBob))
  await h.until(async () => ((await chatWith(b, addressA)) || {}).state === 'ready', 30000)
  const atBob = (await chatWith(b, addressA)).id
  // Второй чат — с человеком, который так и не вошёл: в нём голосуют только устройства Алисы
  const alone = (await a1.createChat(encodeAddress(crypto.randomBytes(32)))).id

  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  const dev1 = a1.profile().device
  const dev2 = a2.profile().device
  const accepted = await h.until(async () => {
    const list = (await a1.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.chats.length === 2 && d.chats.every((c) => c.state === 'active'))
  }, 30000)
  report.check('второе устройство принято в личной базе и в обоих чатах', accepted)
  await a1.send(withBob, 'до отзыва')
  await h.until(async () => (await a2.listChats()).length === 2 && (await texts(a2, (await chatWith(a2, addressB)).id)).length === 1, 30000)
  const atSecond = (await chatWith(a2, addressB)).id

  // ---------------------------------------------------------------
  report.step('2. Большинства нет: отзыв записан, но не подтверждён')
  // Устройства уходят в спокойный миг: их последние записи дошли до остальных (см. test/multi.js, шаг 15)
  await h.calmChat([[a1, withBob], [a2, atSecond], [b, atBob]])
  await a2.close()
  await b.close()
  const self = await refused(() => a1.revokeDevice(dev1))
  report.check('устройство, с которого работаешь, отозвать нельзя', self !== null, self || '')
  const unknown = await refused(() => a1.revokeDevice(b4a.toString(crypto.randomBytes(32), 'hex')))
  report.check('устройство, которого нет в списке, тоже', unknown !== null, unknown || '')

  await a1.revokeDevice(dev2)
  await h.sleep(3000)
  let d = await deviceOf(a1, dev2)
  report.check('в личной базе отзыв ждёт подтверждения: голосующих два, в сети одно', d.account === 'revoking', d.account)
  report.check('в чате с Бобом тоже: голосующих три, в сети одно', inChat(d, withBob) === 'revoking', inChat(d, withBob))
  report.check('итог по устройству — «ждёт подтверждения», а не «отозвано»', d.revoke === 'pending', String(d.revoke))

  // ---------------------------------------------------------------
  report.step('3. Вернулся Боб: в его чате большинство есть')
  b = await start('b')
  const inOne = await h.until(async () => inChat(await deviceOf(a1, dev2), withBob) === 'revoked', 30000)
  report.check('в чате с Бобом отзыв подтверждён: два голоса из трёх', inOne)
  d = await deviceOf(a1, dev2)
  report.check(
    'в личной базе и в чате без Боба отзыв по-прежнему ждёт: там нужен голос самого отзываемого',
    d.account === 'revoking' && inChat(d, alone) === 'revoking',
    d.account + ', ' + inChat(d, alone)
  )
  report.check('итог по устройству всё ещё «ждёт подтверждения»', d.revoke === 'pending')

  // ---------------------------------------------------------------
  report.step('4. Отозванное устройство об отзыве не знает и пишет')
  await a1.close()
  await b.close()
  a2 = await start('a2')
  report.check('пока оно ни с кем не встретилось, оно считает себя действующим', a2.profile().revoked === null)
  await a2.send(atSecond, 'писало уже отозванным')
  report.check('у него самого сообщение в ленте есть', (await texts(a2, atSecond)).includes('я: писало уже отозванным'))

  b = await start('b')
  const learned = await h.until(() => a2.profile().revoked !== null, 30000)
  report.check('встретив Боба, устройство узнало об отзыве', learned, String(a2.profile().revoked))
  const dropped = await h.until(async () => !(await texts(a2, atSecond)).includes('я: писало уже отозванным'), 30000)
  report.check('его сообщение база отвергла: из его же ленты оно пропало', dropped)
  report.check('к Бобу оно не попало', !(await texts(b, atBob)).some((t) => t.includes('писало уже отозванным')))
  const blocked = await refused(() => a2.send(atSecond, 'ещё раз'))
  report.check('писать с отозванного устройства приложение больше не даёт', blocked !== null, blocked || '')
  report.check('чат на нём помечен как отозванный', (await chatWith(a2, addressB)).state === 'revoked')

  // ---------------------------------------------------------------
  report.step('5. Вернулось первое устройство: отзыв подтверждается везде')
  a1 = await start('a1')
  const done = await h.until(async () => (await deviceOf(a1, dev2)).revoke === 'done', 30000)
  d = await deviceOf(a1, dev2)
  report.check(
    'отзыв подтверждён в личной базе и в обоих чатах',
    done,
    'личная база: ' + d.account + ', чаты: ' + d.chats.map((c) => c.state).join(', ')
  )
  const known = await h.until(() => a2.profile().revoked === 'done', 30000)
  report.check('отозванное устройство видит это и у себя', known)

  const before = (await a2.listChats()).length
  await a1.createChat(encodeAddress(crypto.randomBytes(32)))
  await h.sleep(3000)
  report.check('чат, созданный после отзыва, на отозванном устройстве не открывается', (await a2.listChats()).length === before)
  const noPairing = await refused(() => a2.attestDevice(pairingRequest(createPairing())))
  report.check('подключить новое устройство с отозванного приложение не даёт', noPairing !== null, noPairing || '')

  await a2.close()
  await b.send(atBob, 'после отзыва')
  const fixed = await h.until(async () => {
    const list = (await a1.readFeed(withBob)).entries
    return list.length === 2 && list.every((m) => m.fixed)
  }, 30000)
  report.check(
    'чат с Бобом закрепляется без отозванного устройства: голосующих осталось двое',
    fixed,
    (await texts(a1, withBob)).join('  /  ')
  )

  await a1.close()
  await b.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}

// -------------------------------------------------------------------------
async function holes(report) {
  report.step('6. Чего отзыв не закрывает (открытые вопросы, не ошибки проверки)')
  const root = h.tmpRoot('revoke-holes')
  const closables = []
  const alice = await h.newPerson()
  const k1 = alice.device
  const k2 = h.secondDevice(k1)
  const dev2 = b4a.toString(k2.keyPair.publicKey, 'hex')

  const opener = (model, encryptionKey) => async (name, key) => {
    const store = await h.makeStore(root, name)
    const base = await model(store, { key, encryptionKey, ackInterval: 100 })
    closables.push(base, store)
    return base
  }
  const revokedIn = (base) => h.until(async () => chat.deviceState(await chat.devices(base), dev2) === 'revoked')

  // Чат, в котором второе устройство отозвано и отзыв закреплён
  const openX = opener(chat.openChat, crypto.randomBytes(32))
  const x1 = await openX('x1', null)
  await x1.append(chat.ops.init(x1, k1))
  const x2 = await openX('x2', x1.key)
  h.link(x1, x2)
  await h.settle([x1, x2])
  await chat.join(x2, k2)
  await h.settle([x1, x2])
  await h.until(async () => chat.deviceState(await chat.devices(x1), dev2) === 'active')
  await x1.append(chat.ops.revoke(x2.local.key))
  report.check('в чате отзыв второго устройства закреплён', await revokedIn(x1))

  // Отозванное устройство выписывает справку новому ключу и входит с ним в тот же чат
  const k3 = h.secondDevice(k2)
  const x3 = await openX('x3', x1.key)
  h.link(x1, x3)
  await h.settle([x1, x3])
  await chat.join(x3, k3)
  const again = await h.until(() => x3.writable === true, 8000)
  report.check('ОТКРЫТЫЙ ВОПРОС: устройство со справкой от отозванного входит в тот же чат', again)

  // Новый чат той же личности: записи об отзыве в нём нет
  const openY = opener(chat.openChat, crypto.randomBytes(32))
  const y1 = await openY('y1', null)
  await y1.append(chat.ops.init(y1, k1))
  const y2 = await openY('y2', y1.key)
  h.link(y1, y2)
  await h.settle([y1, y2])
  await chat.join(y2, k2)
  const fresh = await h.until(() => y2.writable === true, 8000)
  report.check('ОТКРЫТЫЙ ВОПРОС: отозванное устройство входит в чат, где его не отзывали', fresh)

  // Личная база: отозванное устройство остаётся читателем
  const openP = opener(account.openAccount, crypto.randomBytes(32))
  const p1 = await openP('p1', null)
  await p1.append(account.ops.init(p1, k1))
  const p2 = await openP('p2', p1.key)
  h.link(p1, p2)
  await h.settle([p1, p2])
  await account.join(p2, k2)
  await h.settle([p1, p2])
  await h.until(async () => account.deviceState((await account.read(p1)).devices, dev2) === 'active')
  await p1.append(account.ops.revoke(p2.local.key))
  await h.until(async () => account.deviceState((await account.read(p1)).devices, dev2) === 'revoked')
  const secret = { key: crypto.randomBytes(32), encryptionKey: crypto.randomBytes(32), createdAt: Date.now() }
  await p1.append(account.ops.chat(secret))
  const leaked = await h.until(async () => {
    const found = (await account.read(p2)).chats.find((c) => c.key === b4a.toString(secret.key, 'hex'))
    return found !== undefined && found.encryptionKey === b4a.toString(secret.encryptionKey, 'hex')
  }, 8000)
  report.check('ОТКРЫТЫЙ ВОПРОС: отозванное устройство читает личную базу и видит ключ нового чата', leaked)

  await h.cleanup(root, closables)
}

// -------------------------------------------------------------------------
// Устройство потеряно навсегда, а голосующих в личной базе было два: отзыв в ней не подтверждается.
// Можно ли при этом подключить новое устройство и работать дальше.
async function third(report) {
  report.step('7. Второе устройство потеряно, отзыв в личной базе не подтверждён: подключаем третье')
  const root = h.tmpRoot('revoke-third')
  const testnet = await createTestnet(3)
  const secrets = { a1: await createSecret(), b: await createSecret() }
  const start = async (name) => {
    const app = new Messenger({
      storage: path.join(root, name),
      secret: secrets[name],
      bootstrap: testnet.bootstrap,
      ackInterval: 100,
      deviceName: name
    })
    await app.ready()
    return app
  }
  const feed = async (app, id) => (await app.readFeed(id)).entries
  const texts = async (app, id) => (await feed(app, id)).map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
  const chatWith = async (app, address) => (await app.listChats()).find((c) => c.peer === address) || null
  const deviceOf = async (app, key) => (await app.listDevices()).devices.find((d) => d.device === key)
  const inChat = (device, id) => (device.chats.find((c) => c.id === id) || {}).state

  let a1 = await start('a1')
  const b = await start('b')
  const addressA = a1.profile().address
  const addressB = b.profile().address
  const withBob = (await a1.createChat(addressB)).id
  await b.acceptInvite(await a1.getInvite(withBob))
  await h.until(async () => ((await chatWith(b, addressA)) || {}).state === 'ready', 30000)
  const atBob = (await chatWith(b, addressA)).id
  await a1.send(withBob, 'до потери')

  secrets.a2 = h.pairWith(a1)
  let a2 = await start('a2')
  const dev2 = a2.profile().device
  await h.until(async () => {
    const list = (await a1.listDevices()).devices
    return list.length === 2 && list.every((d) => d.account === 'active' && d.chats.every((c) => c.state === 'active'))
  }, 30000)

  // Второе устройство пропало. Первое его отзывает
  await h.calmChat([[a1, withBob], [a2, ((await chatWith(a2, addressB)) || {}).id], [b, atBob]])
  await a2.close()
  await a1.revokeDevice(dev2)
  const inChatDone = await h.until(async () => inChat(await deviceOf(a1, dev2), withBob) === 'revoked', 30000)
  let d = await deviceOf(a1, dev2)
  report.check(
    'отзыв потерянного устройства: в чате с Бобом подтверждён, в личной базе ждёт',
    inChatDone && d.account === 'revoking' && d.revoke === 'pending',
    'личная база: ' + d.account + ', чат: ' + inChat(d, withBob)
  )

  // Третье устройство подключается к оставшемуся
  secrets.a3 = h.pairWith(a1)
  let a3 = await start('a3')
  const dev3 = a3.profile().device
  const got = await h.until(async () => ((await chatWith(a3, addressB)) || {}).state === 'ready', 30000)
  report.check('третье устройство получило чаты и вошло в чат с Бобом', got && a3.profile().address === addressA)
  const id3 = ((await chatWith(a3, addressB)) || {}).id
  const history = await h.until(async () => (await texts(a3, id3)).join('|') === 'я: до потери', 30000)
  report.check('прежняя переписка у него есть', history)
  await a3.send(id3, 'с третьего')
  const reached = await h.until(async () => (await texts(b, atBob)).includes('он: с третьего'), 30000)
  report.check('его сообщение дошло до Боба', reached)
  const fixed = await h.until(async () => (await feed(a3, id3)).every((m) => m.fixed), 30000)
  report.check('и закрепилось', fixed)
  const inChat3 = await h.until(async () => {
    const x = await deviceOf(a1, dev3)
    return x !== undefined && inChat(x, withBob) === 'active'
  }, 30000)
  report.check('в чате вход третьего устройства закреплён: там голосуют первое устройство и Боб', inChat3)
  await h.sleep(3000)
  d = await deviceOf(a1, dev3)
  report.check(
    'в личной базе его вход не закреплён: там всё ждёт голоса потерянного устройства',
    d.account === 'joining',
    d.account
  )

  await a3.renameDevice('Новый ноутбук')
  const renamed = await h.until(async () => ((await deviceOf(a1, dev3)) || {}).name === 'Новый ноутбук', 30000)
  report.check('личная база при этом работает: имя третьего устройства дошло до первого', renamed)
  const stranger = encodeAddress(crypto.randomBytes(32))
  await a1.createChat(stranger)
  const adopted = await h.until(async () => ((await chatWith(a3, stranger)) || {}).state === 'ready', 30000)
  report.check('и новый чат с первого устройства появился на третьем', adopted)

  await a3.close()
  a3 = await start('a3')
  report.check(
    'после перезапуска третье устройство на месте: чаты и переписка',
    (await a3.listChats()).length === 2 && (await texts(a3, id3)).join('|') === 'я: до потери|я: с третьего',
    (await texts(a3, id3)).join('  /  ')
  )

  await h.calmChat([[a1, withBob], [a3, id3], [b, atBob]])
  await a1.close()
  await a3.send(id3, 'без первого')
  const alone = await h.until(async () => {
    const list = await feed(a3, id3)
    return list.length === 3 && list.every((m) => m.fixed) && (await texts(b, atBob)).includes('он: без первого')
  }, 30000)
  report.check('без первого устройства третье пишет Бобу, и порядок закрепляется', alone)

  // Потерянное устройство всё же нашлось
  a1 = await start('a1')
  a2 = await start('a2')
  const done = await h.until(async () => {
    const lost = await deviceOf(a1, dev2)
    const added = await deviceOf(a1, dev3)
    return lost !== undefined && added !== undefined && lost.revoke === 'done' && added.account === 'active'
  }, 30000)
  d = await deviceOf(a1, dev3)
  report.check('если потерянное устройство появилось, в личной базе закрепляются и отзыв, и вход третьего', done, 'третье: ' + d.account)

  await a1.close()
  await a2.close()
  await a3.close()
  await b.close()
  await testnet.destroy()
  await h.cleanup(root, [])
}

module.exports = async function revokeCheck(report) {
  await scenario(report)
  await holes(report)
  await third(report)
}
