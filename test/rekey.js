// Проверка «Смена ключа личной базы».
//
// Отзыв устройства заводит человеку новую личную базу с новым ключом (core/keyring.js). Проверяется, что
// отозванное устройство её не получает, а все свои к ней приходят, в каком бы порядке ни встречались.
//
// Первая часть — правила самой базы, без сети: кого она впускает. Остальное — ядра приложения через Hyperswarm.
// «Не было на связи» здесь значит «приложение выключено»: порядок встреч задаёт порядок запусков.
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const IdentityKey = require('keet-identity-key')
const path = require('path')
const z32 = require('z32')
const b4a = require('b4a')
const Messenger = require('../core/messenger')
const account = require('../core/account')
const { createSecret, openSecret, createPairing, pairingRequest, finishPairing } = require('../core/identity')
const { encodeAddress } = require('../core/codec')
const h = require('./helpers')

const hex = (buf) => b4a.toString(buf, 'hex')
const keyOf = (device) => hex(device.keyPair.publicKey)
const stranger = () => encodeAddress(crypto.randomBytes(32))

// -------------------------------------------------------------------------
async function model(report) {
  report.step('1. Кого впускает база с новым ключом')
  const root = h.tmpRoot('rekey-model')
  const closables = []
  const phrase = await createSecret()
  const k1 = openSecret(phrase).device
  const lost = h.secondDevice(k1) // это отзовут
  const own = h.secondDevice(lost) // подключено через отзываемое, человек подтвердил
  const thief = h.secondDevice(lost) // подключено через отзываемое, человек не подтвердил
  const fourth = h.secondDevice(k1)

  const open = (encryptionKey) => async (name, key) => {
    const store = await h.makeStore(root, name)
    const base = await account.openAccount(store, { key, encryptionKey, ackInterval: 100 })
    closables.push(base, store)
    return base
  }

  // Прежняя база: четыре устройства, чат, имя и подпись
  const openOld = open(crypto.randomBytes(32))
  const p1 = await openOld('p1', null)
  const friend = crypto.randomBytes(32)
  const secret = { key: crypto.randomBytes(32), encryptionKey: crypto.randomBytes(32), createdAt: 1000 }
  await p1.append([
    account.ops.init(p1, k1),
    account.ops.name('первое'),
    account.ops.seen(5000),
    account.ops.chat(secret),
    account.ops.profile('Алиса', 7000),
    account.ops.contact(friend, 'Боря', 8000)
  ])
  for (const [name, device] of [['p2', lost], ['p3', own], ['p4', thief]]) {
    const base = await openOld(name, p1.key)
    h.link(p1, base)
    await h.settle([p1, base])
    await account.join(base, device)
    await h.until(() => base.writable)
    await base.append(account.ops.name(name))
    await h.settle([p1, base])
  }
  const old = await account.read(p1)
  const chain = (device) => old.own.get(keyOf(device)).chain
  report.check(
    'через кого подключено каждое устройство, видно по справкам в прежней базе',
    chain(k1).length === 1 && chain(lost).join() === [k1, lost].map(keyOf).join() && chain(own).join() === [k1, lost, own].map(keyOf).join()
  )

  // Новая: отозвано одно, через него подключённое своё оставлено
  const openNew = open(crypto.randomBytes(32))
  const n1 = await openNew('n1', null)
  const gone = new Map([
    [keyOf(lost), { keep: [keyOf(own)] }],
    [keyOf(thief), { keep: [] }]
  ])
  await n1.append(account.renewal(n1, k1, old, { gone, past: [hex(p1.key)] }))
  let now = await account.read(n1)
  report.check(
    'чаты, имя, подписи, имена устройств и отметки перенесены',
    now.chats.length === 1 &&
      now.chats[0].encryptionKey === hex(secret.encryptionKey) &&
      now.chats[0].createdAt === 1000 &&
      now.profile.name === 'Алиса' &&
      now.profile.ts === 7000 &&
      now.contacts.get(hex(friend)).name === 'Боря' &&
      now.names.get(keyOf(lost)) === 'p2' &&
      now.names.get(keyOf(own)) === 'p3' &&
      now.seen.get(keyOf(k1)) === 5000
  )
  report.check('ключ прежней базы записан', now.past.join() === hex(p1.key))
  const states = () => [k1, lost, own, thief].map((d) => now.own.get(keyOf(d)).state).join(', ')
  await h.until(async () => {
    now = await account.read(n1)
    return now.own.get(keyOf(k1)).state === 'active'
  })
  report.check(
    'отозванные отозваны сразу, подтверждать это некому; остальные ждут нового ключа',
    states() === 'active, revoked, waiting, revoked',
    states()
  )

  // Все, кого ниже пробуем впустить, знают ключ новой базы: проверяется сама база, а не секретность ключа
  const enters = async (name, device, ms = 4000) => {
    const base = await openNew(name, n1.key)
    h.link(n1, base)
    await h.settle([n1, base])
    await account.join(base, device)
    return { base, ok: await h.until(() => base.writable, ms) }
  }
  report.check('отозванное устройство не входит', !(await enters('x1', lost)).ok)
  report.check('неподтверждённое, подключённое через него, тоже', !(await enters('x2', thief)).ok)
  report.check('новое со справкой от отозванного тоже', !(await enters('x3', h.secondDevice(lost))).ok)
  const other = await h.newPerson()
  report.check('чужая личность не входит', !(await enters('x4', other.device)).ok)

  // Справка от самой личности, но ни одного знакомого устройства в ней нет: так выглядит тот, кто украл фразу
  const forged = crypto.keyPair()
  const identity = await IdentityKey.from({ mnemonic: JSON.parse(phrase).mnemonic })
  const self = { keyPair: forged, proof: await identity.bootstrap(forged.publicKey) }
  report.check('устройство с первой справкой, которого здесь не знают, не входит', !(await enters('x5', self)).ok)

  const good = await enters('n3', own, 10000)
  report.check('подтверждённое человеком входит', good.ok)
  report.check('и подключённое через него уже после смены ключа тоже', (await enters('n5', h.secondDevice(own), 10000)).ok)

  await n1.append(account.ops.revoke(good.base.local.key))
  await h.sleep(500)
  now = await account.read(n1)
  report.check('запись об отзыве в такой базе не действует: отзыв — это следующая база', now.own.get(keyOf(own)).keep === null)

  await n1.append(account.ops.known({ device: keyOf(fourth), chain: [keyOf(k1), keyOf(fourth)], name: 'четвёртое' }))
  await n1.append(account.ops.known({ device: keyOf(thief), chain: [keyOf(k1), keyOf(thief)] }))
  now = await account.read(n1)
  report.check(
    'знакомое устройство можно добавить позже, отозванное так не вернуть',
    now.own.get(keyOf(fourth)).state === 'waiting' && now.names.get(keyOf(fourth)) === 'четвёртое' && now.own.get(keyOf(thief)).state === 'revoked'
  )

  await h.cleanup(root, closables)
}

// -------------------------------------------------------------------------
// Одна сеть и набор приложений одного человека
async function world(name) {
  const root = h.tmpRoot('rekey-' + name)
  const testnet = await createTestnet(3)
  const secrets = {}
  const running = new Map()
  const warnings = []
  const w = {
    secrets,
    warnings,
    async start(who) {
      if (!secrets[who]) secrets[who] = await createSecret()
      const app = new Messenger({
        storage: path.join(root, who),
        secret: secrets[who],
        bootstrap: testnet.bootstrap,
        ackInterval: 100,
        deviceName: who
      })
      app.on('warning', (text) => warnings.push(who + ': ' + text))
      await app.ready()
      running.set(who, app)
      return app
    },
    async stop(...names) {
      for (const who of names) {
        await running.get(who).close()
        running.delete(who)
      }
    },
    // Подключает устройство who через via и ждёт, пока оба примут друг друга
    async pair(who, via) {
      secrets[who] = h.pairWith(via)
      const app = await w.start(who)
      const key = app.profile().device
      await h.until(async () => ((await w.device(via, key)) || {}).account === 'active' && (await w.device(app, key)) !== undefined, 30000)
      return app
    },
    device: async (app, key) => (await app.listDevices()).devices.find((d) => d.device === key),
    async end() {
      await w.stop(...running.keys())
      await testnet.destroy()
      await h.cleanup(root, [])
    }
  }
  return w
}

const baseKey = (app) => app.keyring.record.key
const chats = async (app) => (await app.listChats()).map((c) => c.peer).sort().join()
const refused = async (fn) => {
  try {
    await fn()
    return null
  } catch (err) {
    return err.message
  }
}
const goneIn = async (app) =>
  (await app.listDevices()).devices
    .filter((d) => d.account === 'revoked')
    .map((d) => d.name)
    .sort()
    .join()

async function revocation(report) {
  report.step('2. Все в сети: отозванное ключа не получает, остальные переходят')
  const w = await world('live')
  const a1 = await w.start('a1')
  const first = stranger()
  await a1.createChat(first)
  let a2 = await w.pair('a2', a1)
  const a3 = await w.pair('a3', a2)
  const dev2 = a2.profile().device
  const dev3 = a3.profile().device
  await h.until(async () => (await w.device(a1, dev3)) !== undefined && (await w.device(a1, dev3)).account === 'active' && (await chats(a3)) === first, 30000)
  await a1.setName('Алиса')
  await a1.renameContact(first, 'Первый')

  // Вор подключает через украденное устройство ещё одно, пока об отзыве никто не знает
  w.secrets.x = h.pairWith(a2)

  const asked = await refused(() => a1.revokeDevice(dev2))
  report.check('через отзываемое подключено другое: без ответа о нём отзыв не идёт', asked !== null, asked || '')
  const before = baseKey(a1)
  await a1.revokeDevice(dev2, { own: [dev3] })
  report.check('ключ личной базы сменился сразу', baseKey(a1) !== before && a1.snapshot.version === 2)
  const d = await w.device(a1, dev2)
  report.check('отозванное в личной базе отозвано сразу, ждать никого не нужно', d.account === 'revoked', d.account)

  report.check('третье устройство перешло в новую базу', await h.until(() => baseKey(a3) === baseKey(a1), 30000))
  report.check(
    'и принято в ней',
    await h.until(async () => (await w.device(a1, dev3)).account === 'active' && (await w.device(a3, dev3)).account === 'active', 30000)
  )
  report.check('отозванное узнало, что отозвано', await h.until(() => a2.profile().revoked === 'done', 30000), String(a2.profile().revoked))

  const second = stranger()
  await a1.createChat(second)
  await a1.renameContact(second, 'Второй')
  const both = [first, second].sort().join()
  report.check('новый чат появился на третьем устройстве', await h.until(async () => (await chats(a3)) === both, 30000))
  await a3.setName('Алиса К.')
  report.check('имя, заданное на третьем, дошло до первого', await h.until(() => a1.profile().name === 'Алиса К.', 30000))
  await h.sleep(2000)
  const known = [a2.keyring.record.key, ...(a2.keyring.record.past || [])]
  const offered = [...a2.keyring.handover.links].map((link) => link.offer).filter((offer) => offer !== null && offer.key === baseKey(a1))
  report.check('отозванному ключ новой базы не называли', !known.includes(baseKey(a1)) && !a2.keyring.moving && offered.length === 0)
  report.check('нового чата и новых имён на отозванном нет', (await chats(a2)) === first && a2.profile().name === 'Алиса')
  report.check('прежняя база у отозванного осталась', (await account.read(a2.account)).chats.length === 1)

  report.step('3. Подключённое вором устройство и само отозванное после перезапуска')
  const x = await w.start('x')
  report.check('подключённому через отозванное говорят, что оно отозвано', await h.until(() => x.profile().revoked === 'done', 30000))
  report.check('в новый список оно не попало', (await a1.listDevices()).devices.length === 3)
  await w.stop('a1', 'a3', 'a2', 'x')
  a2 = await w.start('a2')
  report.check('после перезапуска без сети отозванное помнит, что отозвано', a2.profile().revoked === 'done')
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

async function late(report) {
  report.step('4. Устройство было выключено, когда ключ сменили')
  const w = await world('late')
  let a1 = await w.start('a1')
  const first = stranger()
  await a1.createChat(first)
  const a2 = await w.pair('a2', a1)
  let a3 = await w.pair('a3', a1)
  const dev2 = a2.profile().device
  const dev3 = a3.profile().device
  await h.until(async () => (await chats(a3)) === first && (await a3.listDevices()).devices.length === 3, 30000)
  await h.settle([a1.account, a2.account, a3.account])
  await w.stop('a2', 'a3')

  // Запрос на подключение принят до смены ключа, а само новое устройство включат после неё
  w.secrets.a4 = h.pairWith(a1)
  await a1.revokeDevice(dev2)
  const second = stranger()
  await a1.createChat(second)
  let d = await w.device(a1, dev3)
  report.check('пока третье не появилось, о нём известно, что нового ключа у него нет', d.account === 'waiting' && d.name === 'a3', d.account)
  await w.stop('a1')

  // Третье о смене ключа не знает и пишет в прежнюю базу
  a3 = await w.start('a3')
  const third = stranger()
  await a3.createChat(third)
  await a3.renameContact(first, 'Подпись с третьего')
  report.check('без сети отставшее работает как раньше', a3.profile().revoked === null && (await chats(a3)) === [first, third].sort().join())
  a1 = await w.start('a1')
  const all = [first, second, third].sort().join()
  report.check('встретив первое, оно перешло в новую базу', await h.until(() => baseKey(a3) === baseKey(a1), 30000))
  report.check('чат с первого на нём появился', await h.until(async () => (await chats(a3)) === all, 30000))
  report.check(
    'записанное им в прежнюю базу не потерялось',
    await h.until(async () => (await chats(a1)) === all && (await a1.listChats()).find((c) => c.peer === first).contactName === 'Подпись с третьего', 30000)
  )

  const a4 = await w.start('a4')
  report.check('подключённое перед сменой ключа устройство получило новую базу', await h.until(() => baseKey(a4) === baseKey(a1), 30000))
  report.check('и чаты', await h.until(async () => (await chats(a4)) === all, 30000))
  const a5 = await w.pair('a5', a3)
  report.check('после смены ключа новое устройство подключается как обычно', await h.until(async () => (await chats(a5)) === all, 30000))
  d = await w.device(a1, a5.profile().device)
  report.check('видно, через кого оно подключено', d !== undefined && d.via.includes(dev3))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

async function torn(report) {
  report.step('5. Переход оборвался: данных новой базы ещё нет, а сети нет')
  const w = await world('torn')
  let a1 = await w.start('a1')
  const first = stranger()
  await a1.createChat(first)
  const a2 = await w.pair('a2', a1)
  let a3 = await w.pair('a3', a1)
  const dev2 = a2.profile().device
  await h.until(async () => (await chats(a3)) === first, 30000)
  await w.stop('a2', 'a3')
  await a1.revokeDevice(dev2)
  const offer = a1.keyring._offer()
  await w.stop('a1')

  a3 = await w.start('a3')
  await a3.keyring.locked(() => a3.keyring._move(offer))
  await w.stop('a3')
  const started = Date.now()
  a3 = await w.start('a3')
  const took = Date.now() - started
  report.check('приложение запускается и без новой базы', took < 8000, took + ' мс')
  report.check('чаты на месте', (await chats(a3)) === first)
  report.check('окно знает, что список устройств прежний', (await a3.listDevices()).moving === true)
  const said = await refused(() => a3.setName('Алиса'))
  report.check('имя сейчас не меняется, и сказано почему', said !== null && said.includes('Ключ списка'), said || '')
  const pairing = await refused(() => h.pairWith(a3))
  report.check('другое устройство сейчас не подключить', pairing !== null, pairing || '')
  const second = stranger()
  await a3.createChat(second)
  await h.sleep(2000)
  // Пустые записи голосования Autobase добавляет и сам; содержимого в них нет
  const left = await account.read(a3.account)
  report.check(
    'в прежнюю базу ни чат, ни имя не попали: её читает и отозванное',
    left.chats.map((c) => c.key).join() === a3.snapshot.chats.map((c) => c.key).join() && left.chats.length === 1 && left.profile === null
  )

  a1 = await w.start('a1')
  report.check('первое появилось: переход закончен', await h.until(() => !a3.keyring.moving && baseKey(a3) === baseKey(a1), 30000))
  report.check('чат, созданный посреди перехода, дошёл до первого', await h.until(async () => (await chats(a1)) === [first, second].sort().join(), 30000))
  await a3.setName('Алиса')
  report.check('имя снова меняется', await h.until(() => a1.profile().name === 'Алиса', 30000))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))
  await w.end()
}

async function race(report) {
  report.step('6. Одно устройство отозвали сразу с двух, не видя друг друга')
  const w = await world('race')
  let a1 = await w.start('a1')
  const a2 = await w.pair('a2', a1)
  let a3 = await w.pair('a3', a1)
  let a4 = await w.pair('a4', a1)
  const dev2 = a2.profile().device
  const dev4 = a4.profile().device
  await h.until(async () => (await a3.listDevices()).devices.length === 4 && (await a4.listDevices()).devices.length === 4, 30000)
  await h.settle([a1.account, a2.account, a3.account, a4.account])
  await w.stop('a2', 'a3', 'a4')
  await a1.revokeDevice(dev2)
  const fromFirst = stranger()
  await a1.createChat(fromFirst)
  const first = baseKey(a1)
  await w.stop('a1')
  a3 = await w.start('a3')
  await a3.revokeDevice(dev2)
  const fromThird = stranger()
  await a3.createChat(fromThird)
  const keys = [first, baseKey(a3)].sort()
  a1 = await w.start('a1')
  const both = [fromFirst, fromThird].sort().join()
  report.check('сошлись на базе с меньшим ключом', keys[0] !== keys[1] && (await h.until(() => baseKey(a1) === keys[0] && baseKey(a3) === keys[0], 30000)))
  report.check('чаты с обоих на месте', await h.until(async () => (await chats(a1)) === both && (await chats(a3)) === both, 30000))

  report.step('7. С двух устройств отозвали разных')
  await w.stop('a1')
  await a3.revokeDevice(dev4)
  await w.stop('a3')
  // Четвёртое в это время само отзывает третье: о том, что отозвано, оно не знает
  a4 = await w.start('a4')
  await a4.revokeDevice(a3.profile().device)
  a1 = await w.start('a1')
  // Первое встретило четвёртое раньше третьего и приняло его отзыв. Его записи оно признаёт: отозванным
  // четвёртое не считает. Это граница решения: кто из двух своих устройств прав, ядро не знает
  const firstSees = await h.until(async () => (await goneIn(a1)) === 'a2,a3', 30000)
  report.check('первое приняло отзыв от того, кого встретило раньше', firstSees, await goneIn(a1))
  a3 = await w.start('a3')
  report.check('отозванному им третьему об этом сказано', await h.until(() => a3.profile().revoked === 'done', 30000))
  await w.end()

  const v = await world('split')
  let b1 = await v.start('b1')
  const b2 = await v.pair('b2', b1)
  let b3 = await v.pair('b3', b1)
  const b4 = await v.pair('b4', b1)
  const lost = [b2.profile().device, b4.profile().device]
  await h.until(async () => (await b3.listDevices()).devices.length === 4, 30000)
  await h.settle([b1.account, b2.account, b3.account, b4.account])
  await v.stop('b2', 'b3', 'b4')
  await b1.revokeDevice(lost[0])
  await v.stop('b1')
  b3 = await v.start('b3')
  await b3.revokeDevice(lost[1])
  b1 = await v.start('b1')
  const merged = await h.until(async () => baseKey(b1) === baseKey(b3) && (await goneIn(b1)) === 'b2,b4' && (await goneIn(b3)) === 'b2,b4', 40000)
  report.check('два отзыва сложились: отозваны оба, база одна', merged, (await goneIn(b1)) + ' / ' + (await goneIn(b3)))
  report.check('оба оставшихся в ней приняты', await h.until(async () => (await b1.listDevices()).devices.filter((d) => d.account === 'active').length === 2, 30000))
  report.check('предупреждений нет', v.warnings.length === 0, v.warnings.join('; '))
  await v.end()
}

async function before(report) {
  report.step('8. Отзыв, сделанный до того, как ключ научились менять')
  const w = await world('old')
  const a1 = await w.start('a1')
  const first = stranger()
  await a1.createChat(first)
  const a2 = await w.pair('a2', a1)
  const a3 = await w.pair('a3', a2)
  const dev2 = a2.profile().device
  await h.until(async () => (await a1.listDevices()).devices.filter((d) => d.account === 'active').length === 3 && (await chats(a3)) === first, 30000)
  const was = baseKey(a1)
  // Так отзывали сборки до 0.4.0: записью в самой базе
  const record = (await account.read(a1.account)).devices.find((d) => d.device === dev2)
  await a1.account.append(account.ops.revoke(b4a.from(record.key, 'hex')))
  await a1.reconcile()
  report.check('ключ сменился сам', await h.until(() => baseKey(a1) !== was && a1.snapshot.version === 2, 30000))
  report.check(
    'подключённое через отозванное осталось своим и перешло следом',
    await h.until(async () => baseKey(a3) === baseKey(a1) && (await goneIn(a3)) === 'a2' && (await goneIn(a1)) === 'a2', 30000)
  )
  report.check('отозванное осталось с прежним ключом', baseKey(a2) === was && (await h.until(() => a2.profile().revoked !== null, 30000)))
  report.check('предупреждений нет', w.warnings.length === 0, w.warnings.join('; '))

  // Строку ответа от базы с новым ключом прежняя сборка принять не должна: вид она построила бы другой
  const pending = createPairing()
  const answer = a1.attestDevice(pairingRequest(pending))
  report.check('ответ новому устройству помечен другим видом', z32.decode(answer.trim())[0] === 4 && finishPairing(pending, answer) !== null)
  await w.end()
}

module.exports = async function rekeyCheck(report) {
  await model(report)
  await revocation(report)
  await late(report)
  await torn(report)
  await race(report)
  await before(report)
}
