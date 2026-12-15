// Проверка «Лента по приходу». Сценарий 8 из пробы (4-order/order.js) и то, чего в пробе не было:
// лента лежит на диске, переживает перезапуск и обновляется по изменениям.
const crypto = require('hypercore-crypto')
const path = require('path')
const { openChat, join, ops, messages, hex } = require('../core/chat')
const { Feed } = require('../core/feed')
const LocalDB = require('../core/localdb')
const h = require('./helpers')

const MIN = 60 * 1000

// Мир из нескольких устройств без сети: кто с кем сейчас соединён, решает проверка
async function world(label) {
  const root = h.tmpRoot(label)
  const encryptionKey = crypto.randomBytes(32)
  const links = new Map()
  const all = []
  let chatKey = null

  const pair = (a, b) => [a.name, b.name].sort().join('|')

  async function start(device) {
    device.store = await h.makeStore(root, device.name)
    device.db = new LocalDB(path.join(root, device.name + '-local'))
    await device.db.ready()
    device.chat = await openChat(device.store, { key: chatKey, encryptionKey, ackInterval: 100 })
    device.feed = new Feed(device.db, 'chat')
    await device.feed.ready()
    await device.feed.add(device.chat, { first: true })
  }

  return {
    // Первое устройство создаёт чат
    async open(name, keys) {
      const device = { name, keys }
      await start(device)
      all.push(device)
      if (chatKey === null) {
        chatKey = device.chat.key
        await device.chat.append(ops.init(device.chat, keys))
      }
      return device
    },
    // Остальные получают чат и входят по справке
    async enter(name, keys, online) {
      const device = await this.open(name, keys)
      this.mesh([...online, device])
      await h.settle([...online, device].map((d) => d.chat))
      await join(device.chat, keys)
      await h.settle([...online, device].map((d) => d.chat))
      return device
    },
    connect(a, b) {
      if (!links.has(pair(a, b))) links.set(pair(a, b), h.link(a.chat, b.chat))
    },
    mesh(devices) {
      for (let i = 0; i < devices.length; i++) {
        for (let j = i + 1; j < devices.length; j++) this.connect(devices[i], devices[j])
      }
    },
    // Устройство уходит из сети
    async leave(device) {
      for (const [key, unlink] of links) {
        if (!key.split('|').includes(device.name)) continue
        unlink()
        links.delete(key)
      }
      await h.calm(device.chat)
    },
    // Закрывает всё на устройстве и открывает заново с диска, как при перезапуске приложения
    async restart(device) {
      await this.leave(device)
      await device.feed.close()
      await device.chat.close()
      await device.db.close()
      await device.store.close()
      await start(device)
    },
    sync: (devices) => h.settle(devices.map((d) => d.chat)),
    async done() {
      const closables = []
      for (const d of all) closables.push(d.feed, d.chat, d.db, d.store)
      await h.cleanup(root, closables)
    }
  }
}

const say = (device, text, ts) => device.chat.append(ops.msg(text, ts))
const feedOf = async (device) => {
  await device.feed.update()
  return device.feed.read()
}
const texts = (entries) => entries.map((m) => m.text)
const common = async (device) => (await messages(device.chat)).map((m) => m.text)
const isPrefix = (before, after) => before.every((text, i) => after[i] === text)

// Ждёт, пока лента устройства закрепится целиком
const allFixed = (device) =>
  h.until(async () => {
    const list = await feedOf(device)
    return list.length > 0 && list.every((m) => m.fixed)
  })

// -------------------------------------------------------------------------
async function apart(report) {
  report.step('1. Двое писали без связи и встретились')
  const w = await world('feed-1')
  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const a = await w.open('A', alice.device)
  await a.chat.append(ops.addMember(bob.identityPublicKey))
  const b = await w.enter('B', bob.device, [a])

  // Время написания задаём сами, чтобы проверить подпись опоздавших: час назад и дальше по минутам
  const t0 = Date.now() - 60 * MIN
  await say(a, 'A: раз', t0)
  await w.sync([a, b])
  await say(b, 'B: два', t0 + MIN)
  await w.sync([a, b])
  report.check('пока оба в сети, лента закрепляется целиком', (await allFixed(a)) && (await allFixed(b)))

  await w.leave(a)
  await w.leave(b)
  await say(a, 'A: без связи 1', t0 + 10 * MIN)
  await say(a, 'A: без связи 2', t0 + 11 * MIN)
  await say(b, 'B: без связи 1', t0 + 12 * MIN)
  await say(b, 'B: без связи 2', t0 + 13 * MIN)
  await h.calm(a.chat)
  await h.calm(b.chat)
  const beforeA = texts(await feedOf(a))
  const beforeB = texts(await feedOf(b))
  const tail = (await feedOf(a)).filter((m) => !m.fixed).length
  report.check('написанное без связи в ленте есть, но не закреплено', beforeA.length === 4 && tail === 2)

  w.connect(a, b)
  await w.sync([a, b])
  await allFixed(a)
  await allFixed(b)
  const afterA = await feedOf(a)
  const afterB = await feedOf(b)
  const commonA = await common(a)
  const commonB = await common(b)

  report.check('у Алисы прочитанное не сдвинулось, чужое встало в конец', isPrefix(beforeA, texts(afterA)) && afterA.length === 6)
  report.check('у Боба прочитанное не сдвинулось, чужое встало в конец', isPrefix(beforeB, texts(afterB)) && afterB.length === 6)
  report.check('общий порядок в базе у обоих одинаковый', commonA.join('|') === commonB.join('|'))
  report.check(
    'общий порядок отличается от ленты хотя бы у одного: перестановка была',
    commonA.join('|') !== texts(afterA).join('|') || commonB.join('|') !== texts(afterB).join('|')
  )
  report.check('после встречи всё закреплено у обоих', afterA.every((m) => m.fixed) && afterB.every((m) => m.fixed))

  // У Боба сообщения Алисы (10-я и 11-я минута) встали после его собственных (12-я и 13-я)
  const lateB = afterB.filter((m) => m.late).map((m) => m.text)
  const lateA = afterA.filter((m) => m.late).map((m) => m.text)
  report.check(
    'у Боба опоздавшими помечены оба сообщения Алисы, написанные раньше его последних',
    lateB.join('|') === 'A: без связи 1|A: без связи 2',
    lateB.join(', ') || 'нет помеченных'
  )
  report.check('у Алисы опоздавших нет: сообщения Боба написаны позже её собственных', lateA.length === 0)
  const kept = afterB.find((m) => m.text === 'A: без связи 1')
  report.check('у опоздавшего сохранено время написания, а не прихода', kept && kept.ts === t0 + 10 * MIN && kept.at > kept.ts)
  report.note('лента Алисы:  ' + texts(afterA).join('  /  '))
  report.note('лента Боба:   ' + texts(afterB).join('  /  '))
  report.note('общий порядок: ' + commonA.join('  /  '))

  // -----------------------------------------------------------------------
  report.step('2. Перезапуск: лента читается с диска')
  const readsBefore = a.feed.reads
  await w.restart(a)
  const restored = await feedOf(a)
  report.check('после перезапуска лента та же, собеседника в сети нет', texts(restored).join('|') === texts(afterA).join('|'))
  report.check('порядок, время прихода и пометки сохранились', JSON.stringify(restored) === JSON.stringify(afterA))
  report.check(
    'закреплённые сообщения при открытии из базы не перечитывались',
    a.feed.reads === 0,
    'прочитано ' + a.feed.reads + ', до перезапуска было ' + readsBefore
  )

  // -----------------------------------------------------------------------
  report.step('3. Обновление по изменениям: цена нового сообщения не растёт с длиной чата')
  w.connect(a, b)
  await w.sync([a, b])
  for (let i = 1; i <= 30; i++) await say(i % 2 ? a : b, (i % 2 ? 'A' : 'B') + ': длинный чат ' + i)
  await w.sync([a, b])
  await allFixed(a)
  await allFixed(b)
  const size = (await feedOf(b)).length
  const reads = b.feed.reads
  await say(a, 'A: ещё одно')
  await w.sync([a, b])
  await allFixed(b)
  const spent = b.feed.reads - reads
  report.check('в ленте Боба 37 сообщений', size === 36 && (await feedOf(b)).length === 37, String(size + 1))
  // Новое сообщение читается один раз как новое и один раз, когда закрепилось;
  // запас на то, что закрепление приходит несколькими шагами
  report.check('на одно новое сообщение из базы прочитано не больше пяти', spent <= 5, 'прочитано ' + spent)

  // База переставила хвост, пока лента его читала: снимок вида обрезан, и hypercore отвечает
  // SNAPSHOT_NOT_AVAILABLE. Поймать это настоящей перестановкой нельзя, поэтому первый снимок портим сами
  const view = a.chat.view
  const realSnapshot = view.snapshot
  let spoiled = 0
  view.snapshot = function (...args) {
    const snap = realSnapshot.apply(this, args)
    if (spoiled++ > 0) return snap
    snap.get = async () => {
      const err = new Error('snapshot at index 13 not available (max compat length 9)')
      err.code = 'SNAPSHOT_NOT_AVAILABLE'
      throw err
    }
    return snap
  }
  const sent = await say(a, 'A: пока читали, хвост переставили')
    .then(() => a.feed.update())
    .then(() => true, (err) => err.message)
  delete view.snapshot
  report.check('перестановка посреди чтения: лента читает заново, а не отвечает ошибкой', sent === true && spoiled >= 2, String(sent))
  report.check('и новое сообщение в ней есть', texts(await feedOf(a)).includes('A: пока читали, хвост переставили'))

  await w.done()
}

// -------------------------------------------------------------------------
async function rejected(report) {
  report.step('4. Сообщение отозванного устройства: появилось у автора и пропало после встречи')
  const w = await world('feed-4')
  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const a2keys = h.secondDevice(alice.device)
  const a1 = await w.open('A1', alice.device)
  await a1.chat.append(ops.addMember(bob.identityPublicKey))
  const b1 = await w.enter('B1', bob.device, [a1])
  const a2 = await w.enter('A2', a2keys, [a1, b1])
  await say(a1, 'A1: начало')
  await w.sync([a1, a2, b1])
  await allFixed(b1)

  // Первое устройство Алисы пропало; со второго она его отзывает. Двое из трёх голосующих в сети
  await w.leave(a1)
  await a2.chat.append(ops.revoke(a1.chat.local.key))
  await w.sync([a2, b1])
  const revoked = await h.until(() => b1.chat.view.core.signedLength >= b1.chat.view.core.length)
  report.check('отзыв закрепился, пока большинство в сети', revoked)

  // Отозванное устройство об отзыве не знает и пишет
  await say(a1, 'A1: писало уже отозванным')
  await h.calm(a1.chat)
  const own = texts(await feedOf(a1))
  report.check('у автора сообщение в ленте есть', own.includes('A1: писало уже отозванным'))

  w.mesh([a1, a2, b1])
  await w.sync([a2, b1])
  await h.calm(a1.chat)
  const gone = await h.until(async () => !texts(await feedOf(a1)).includes('A1: писало уже отозванным'))
  report.check('после встречи база его отвергла, из ленты автора оно пропало', gone)
  report.check('к остальным оно в ленту не попало', !texts(await feedOf(b1)).includes('A1: писало уже отозванным'))
  report.check('остальная лента автора на месте', texts(await feedOf(a1)).join('|') === 'A1: начало')
  await w.done()
}

// -------------------------------------------------------------------------
async function cut(report) {
  report.step('5. Записи отозванного после смены ключа: база их приняла, а лента не считает')
  const w = await world('feed-5')
  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const a1 = await w.open('A1', alice.device)
  await a1.chat.append(ops.addMember(bob.identityPublicKey))
  const b1 = await w.enter('B1', bob.device, [a1])
  const a2 = await w.enter('A2', h.secondDevice(alice.device), [a1, b1])
  await say(a2, 'A2: до смены')
  await w.sync([a1, a2, b1])
  await h.until(async () => texts(await feedOf(b1)).includes('A2: до смены'))
  await b1.feed.cut(new Map([[hex(a2.chat.local.key), a2.chat.local.length]]))
  await say(a2, 'A2: после смены')
  await w.sync([a1, a2, b1])
  const inBase = async () => (await messages(b1.chat)).some((m) => m.text === 'A2: после смены')
  report.check('в базе запись есть', await h.until(inBase))
  await b1.feed.update()
  report.check('в ленте её нет, а прежняя на месте', texts(await feedOf(b1)).join('|') === 'A2: до смены', texts(await feedOf(b1)).join('|'))

  // Пока ленты не было, пришло ещё. После запуска база идёт в ленту раньше, чем чат разберётся, кто отозван
  await b1.feed.close()
  await say(a2, 'A2: пока лента закрыта')
  await say(a1, 'A1: и от первого')
  await w.sync([a1, a2, b1])
  b1.feed = new Feed(b1.db, 'chat')
  await b1.feed.ready()
  await b1.feed.add(b1.chat, { first: true })
  report.check('после перезапуска — тоже', texts(await feedOf(b1)).join('|') === 'A2: до смены|A1: и от первого', texts(await feedOf(b1)).join('|'))
  await w.done()
}

module.exports = async function feedCheck(report) {
  await apart(report)
  await rejected(report)
  await cut(report)
}
