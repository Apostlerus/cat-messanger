// Проверка «Личная база и сопряжение».
//
// Сопряжение: новое устройство показывает запрос, принятое выдаёт ответ, новое собирает из него секрет.
// Личная база: устройства одной личности входят в неё по справке, как в чат, и делят в ней
// список чатов, имена и отметки «в сети».
// И опыт, которого не было в ступени 1: несколько баз в одном хранилище.
const crypto = require('hypercore-crypto')
const z32 = require('z32')
const b4a = require('b4a')
const { openAccount, join, ops, read, deviceState } = require('../core/account')
const chat = require('../core/chat')
const identity = require('../core/identity')
const { encodeAddress } = require('../core/codec')
const h = require('./helpers')

function refused(fn) {
  try {
    fn()
    return null
  } catch (err) {
    return err.message
  }
}

// -------------------------------------------------------------------------
async function pairing(report) {
  report.step('1. Сопряжение: запрос нового устройства и ответ принятого')
  const first = identity.openSecret(await identity.createSecret())
  const keys = { key: crypto.randomBytes(32), encryptionKey: crypto.randomBytes(32) }

  const pending = identity.createPairing()
  const request = identity.pairingRequest(pending)
  report.check('запрос — строка из 53 знаков', request.length === 53, request)
  report.check('запрос не меняется, сколько его ни показывай', identity.pairingRequest(pending) === request)

  const response = identity.attestPairing(first.device, request, keys)
  report.note('ответ — строка из ' + response.length + ' знаков')
  const secret = identity.finishPairing(pending, response)
  const second = identity.openSecret(secret)
  report.check('у второго устройства та же личность', b4a.equals(second.identityPublicKey, first.identityPublicKey))
  report.check('ключ устройства у него свой', !b4a.equals(second.device.keyPair.publicKey, first.device.keyPair.publicKey))
  report.check('фразы личности в его секрете нет', !secret.includes('mnemonic'))
  report.check(
    'ключи личной базы доехали',
    b4a.equals(second.account.key, keys.key) && b4a.equals(second.account.encryptionKey, keys.encryptionKey)
  )

  const raw = z32.decode(response)
  report.check(
    'открытым видом ключей личной базы в ответе нет',
    b4a.indexOf(raw, keys.key) === -1 && b4a.indexOf(raw, keys.encryptionKey) === -1
  )
  const stranger = identity.createPairing()
  const foreign = refused(() => identity.finishPairing(stranger, response))
  report.check('ответ, выданный на запрос другого устройства, не подходит', foreign !== null, foreign || '')

  const at = 150
  const broken = response.slice(0, at) + (response[at] === 'y' ? 'b' : 'y') + response.slice(at + 1)
  report.check('ответ с одним испорченным знаком отвергается', refused(() => identity.finishPairing(pending, broken)) !== null)

  const address = encodeAddress(first.identityPublicKey)
  const mixed = [
    refused(() => identity.attestPairing(first.device, address, keys)),
    refused(() => identity.attestPairing(first.device, response, keys)),
    refused(() => identity.finishPairing(pending, request)),
    refused(() => identity.finishPairing(pending, address))
  ]
  report.check('адрес вместо запроса и запрос вместо ответа отвергаются с объяснением', mixed.every((m) => m !== null), mixed[0] || '')

  const pending3 = identity.createPairing()
  const third = identity.openSecret(
    identity.finishPairing(pending3, identity.attestPairing(second.device, identity.pairingRequest(pending3), keys))
  )
  report.check(
    'подключённое устройство само может подключить следующее',
    b4a.equals(third.identityPublicKey, first.identityPublicKey)
  )
}

// -------------------------------------------------------------------------
async function personalBase(report) {
  report.step('2. Личная база: устройства входят по справке, первое для этого в сети не нужно')
  const root = h.tmpRoot('account')
  const closables = []
  const encryptionKey = crypto.randomBytes(32)
  const alice = await h.newPerson()
  const mallory = await h.newPerson()
  const k1 = alice.device
  const k2 = h.secondDevice(k1)
  const dev1 = b4a.toString(k1.keyPair.publicKey, 'hex')
  const dev2 = b4a.toString(k2.keyPair.publicKey, 'hex')

  const open = async (name, key) => {
    const store = await h.makeStore(root, name)
    const base = await openAccount(store, { key, encryptionKey, ackInterval: 100 })
    closables.push(base, store)
    return base
  }
  const chatRecord = () => ({ key: crypto.randomBytes(32), encryptionKey: crypto.randomBytes(32), createdAt: Date.now() })

  const a1 = await open('a1', null)
  await a1.append(ops.init(a1, k1))
  await a1.append(ops.name('Ноутбук'))
  await a1.append(ops.seen(1000))
  const chat1 = chatRecord()
  await a1.append(ops.chat(chat1))

  const a2 = await open('a2', a1.key)
  let unlink = h.link(a1, a2)
  await h.settle([a1, a2])
  report.check('до входа второе устройство читает личную базу, но не пишет', a2.writable === false && (await read(a2)).chats.length === 1)

  unlink() // первое устройство ушло из сети
  await join(a2, k2)
  await h.calm(a2)
  report.check('второе устройство вошло, пока первого нет в сети', a2.writable === true)
  await a2.append(ops.name('Телефон'))
  await a2.append(ops.seen(2000))
  const chat2 = chatRecord()
  await a2.append(ops.chat(chat2))

  unlink = h.link(a1, a2)
  await h.settle([a1, a2])
  const at1 = await read(a1)
  report.check('первое устройство приняло второе', deviceState(at1.devices, dev2) !== 'absent' && at1.devices.length === 2)
  report.check('имена устройств видны обоим', at1.names.get(dev1) === 'Ноутбук' && at1.names.get(dev2) === 'Телефон')
  report.check('отметки «в сети» видны обоим', at1.seen.get(dev1) === 1000 && at1.seen.get(dev2) === 2000)
  report.check(
    'чат, записанный вторым устройством, виден первому вместе с ключом шифрования',
    at1.chats.some((c) => c.key === b4a.toString(chat2.key, 'hex') && c.encryptionKey === b4a.toString(chat2.encryptionKey, 'hex'))
  )
  const voting = await h.until(() => a1.isIndexer && a2.isIndexer)
  report.check('голосуют оба устройства', voting)

  await a2.append(ops.seen(1500))
  await a2.append(ops.name(''))
  await a2.append(ops.chat({ ...chat1, encryptionKey: crypto.randomBytes(32) }))
  await h.settle([a1, a2])
  const after = await read(a1)
  report.check('отметка «в сети» назад не двигается', after.seen.get(dev2) === 2000)
  report.check('пустое имя не принимается', after.names.get(dev2) === 'Телефон')
  report.check(
    'повторная запись о чате прежнюю не затирает',
    after.chats.find((c) => c.key === b4a.toString(chat1.key, 'hex')).encryptionKey === b4a.toString(chat1.encryptionKey, 'hex')
  )

  report.step('3. Чужая личность и отзыв')
  const m = await open('m', a1.key)
  h.link(a1, m)
  await h.settle([a1, m])
  await join(m, mallory.device)
  await h.settle([a1, m])
  report.check('устройство чужой личности в личную базу не входит', m.writable === false && (await read(a1)).devices.length === 2)

  await a1.append(ops.revoke(a2.local.key))
  const revoked = await h.until(async () => deviceState((await read(a1)).devices, dev2) === 'revoked')
  report.check('отзыв закрепился: оба голосующих в сети', revoked)
  let rejected = false
  try {
    await a2.append(ops.name('Снова я'))
  } catch {
    rejected = true
  }
  await h.settle([a1, a2])
  report.check('записи отозванного устройства база не принимает', rejected && (await read(a1)).names.get(dev2) === 'Телефон')

  await h.cleanup(root, closables)
}

// -------------------------------------------------------------------------
async function namespaces(report) {
  report.step('4. Несколько баз в одном хранилище: личная база и два чата')
  const root = h.tmpRoot('namespaces')
  const person = await h.newPerson()
  const keys = [crypto.randomBytes(32), crypto.randomBytes(32), crypto.randomBytes(32)]

  let store = await h.makeStore(root, 'many')
  let own = await openAccount(store.namespace('account'), { encryptionKey: keys[0] })
  let one = await chat.openChat(store.namespace('chat-1'), { encryptionKey: keys[1] })
  let two = await chat.openChat(store.namespace('chat-2'), { encryptionKey: keys[2] })
  const hexes = (bases, field) => bases.map((b) => b4a.toString(field(b), 'hex'))
  const locals = hexes([own, one, two], (b) => b.local.key)
  const baseKeys = hexes([own, one, two], (b) => b.key)
  report.check('у каждой базы свой журнал устройства', new Set(locals).size === 3)
  report.check('и свой ключ базы', new Set(baseKeys).size === 3)

  await own.append(ops.init(own, person.device))
  await one.append(chat.ops.init(one, person.device))
  await two.append(chat.ops.init(two, person.device))
  await one.append(chat.ops.msg('в первый чат'))
  await own.append(ops.name('Ноутбук'))
  const texts = async (base) => (await chat.messages(base)).map((m) => m.text)
  report.check(
    'запись в одну базу в другие не попадает',
    (await texts(one)).join('|') === 'в первый чат' && (await texts(two)).length === 0 && (await read(own)).names.size === 1
  )

  await own.close()
  await one.close()
  await two.close()
  await store.close()
  store = await h.makeStore(root, 'many')
  own = await openAccount(store.namespace('account'), { key: b4a.from(baseKeys[0], 'hex'), encryptionKey: keys[0] })
  one = await chat.openChat(store.namespace('chat-1'), { key: b4a.from(baseKeys[1], 'hex'), encryptionKey: keys[1] })
  two = await chat.openChat(store.namespace('chat-2'), { key: b4a.from(baseKeys[2], 'hex'), encryptionKey: keys[2] })
  const again = hexes([own, one, two], (b) => b.local.key)
  report.check(
    'после перезапуска каждая база открывается со своим прежним журналом и в неё можно писать',
    again.join('|') === locals.join('|') && own.writable && one.writable && two.writable
  )
  report.check('данные каждой базы на месте', (await texts(one)).length === 1 && (await texts(two)).length === 0)

  // Для сравнения: то же без пространств имён
  const plain = await h.makeStore(root, 'plain')
  const first = await chat.openChat(plain.session(), { encryptionKey: keys[1] })
  const opening = chat.openChat(plain.session(), { encryptionKey: keys[2] })
  opening.catch(() => {})
  const second = await Promise.race([opening, h.sleep(3000).then(() => null)]).catch(() => null)
  const shared = second !== null && b4a.equals(first.local.key, second.local.key)
  report.note(
    'без пространств имён вторая база ' +
      (second === null ? 'за три секунды не открылась' : shared ? 'получила тот же журнал, что первая' : 'получила свой журнал')
  )
  report.check('без пространств имён второй базы со своим журналом не получается', second === null || shared)

  await h.cleanup(root, [own, one, two, store, first, second, plain].filter(Boolean))
}

module.exports = async function accountCheck(report) {
  await pairing(report)
  await personalBase(report)
  await namespaces(report)
}
