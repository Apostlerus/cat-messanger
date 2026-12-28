// Проверка «Чтение базы после догона».
//
// Устройство Боба вошло в чат без связи и читает его, как это делает окно. Тем временем в чат вошло
// второе устройство Алисы, и закрепилась новая переписка. Когда связь возвращается, Autobase догоняет
// историю разом: записи вида на прежних местах меняются, а события truncate нет. Открытый вид
// (base.view) после этого отдаёт прежние записи, поэтому приложение читает через снимок (readView
// в core/base.js). Здесь проверяется, что оно видит верные записи и во время догона, и после него.
const crypto = require('hypercore-crypto')
const path = require('path')
const { openChat, join, ops, messages, devices, members, deviceState, hex } = require('../core/chat')
const { readOne } = require('../core/base')
const { Feed } = require('../core/feed')
const LocalDB = require('../core/localdb')
const h = require('./helpers')

// Догнать историю устройство может и по частям, тогда нужного случая нет. Обычно хватает одной попытки
const ATTEMPTS = 6
const LATER = 40 // сколько сообщений закрепляется, пока устройства нет на связи

const keysOf = async (view) => {
  const out = []
  for await (const entry of view.createReadStream()) out.push(entry.seq + ' ' + entry.key)
  return out
}

async function scenario(root, closables) {
  const encryptionKey = crypto.randomBytes(32)
  const open = async (name, key) => {
    const store = await h.makeStore(root, name)
    const chat = await openChat(store, { key, encryptionKey, ackInterval: 100, fastForward: true })
    closables.push(chat, store)
    return chat
  }

  const alice = await h.newPerson()
  const bob = await h.newPerson()
  const second = h.secondDevice(alice.device)

  const a1 = await open('a1', null)
  await a1.append(ops.init(a1, alice.device))
  await a1.append(ops.addMember(bob.identityPublicKey))
  await a1.append(ops.msg('до входа'))

  const b = await open('b', a1.key)
  const unlink = h.link(a1, b)
  await h.settle([a1, b])
  await messages(b)
  unlink()

  // Боб входит без связи
  await join(b, bob.device)
  await h.calm(b)

  // Лента открыта всё время, как в приложении
  const db = new LocalDB(path.join(root, 'b-local'))
  await db.ready()
  const feed = new Feed(db, 'chat')
  await feed.ready()
  await feed.add(b, { first: true })
  closables.unshift(feed)
  closables.push(db)

  // Без него входит второе устройство Алисы, и переписка закрепляется
  const a2 = await open('a2', a1.key)
  h.link(a1, a2)
  await h.settle([a1, a2])
  await join(a2, second)
  await h.until(() => a2.writable)
  for (let i = 0; i < LATER; i++) await (i % 2 === 0 ? a2 : a1).append(ops.msg('без Боба ' + i))
  await h.settle([a1, a2])

  const owner = new Map([
    [hex(a1.local.key), hex(alice.device.keyPair.publicKey)],
    [hex(a2.local.key), hex(second.keyPair.publicKey)],
    [hex(b.local.key), hex(bob.device.keyPair.publicKey)]
  ])
  // Список устройств верен, если каждый журнал назван один раз и принадлежит своему устройству
  const honest = (list) => new Set(list.map((d) => d.key)).size === list.length && list.every((d) => owner.get(d.key) === d.device)

  // Чтение без остановки, пока идёт догон: приложением и, для сравнения, прямо из открытого вида
  const seen = { reads: 0, wrong: 0, jumped: false }
  b.on('fast-forward', () => {
    seen.jumped = true
  })
  let running = true
  const loop = (async () => {
    while (running) {
      const list = await devices(b)
      seen.reads++
      if (!honest(list)) seen.wrong++
      await members(b)
      await messages(b)
      await keysOf(b.view)
      await new Promise((resolve) => setImmediate(resolve))
    }
  })()

  h.link(a1, b)
  await h.settle([a1, a2, b])
  running = false
  await loop

  // Сколько записей открытый вид отдаёт неверно. Верные — у устройства, которое историю не догоняло
  const right = new Set(await keysOf(a1.view))
  const stale = (await keysOf(b.view)).filter((key) => !right.has(key)).length
  return { a1, b, feed, seen, stale, owner, honest, second, alice, bob }
}

module.exports = async function rereadCheck(report) {
  const closables = []
  let root = null
  let r = null

  report.step('1. Боб был без связи, пока в чат вошло ещё одно устройство и шла переписка')
  for (let n = 1; n <= ATTEMPTS && (r === null || !r.seen.jumped); n++) {
    if (r !== null) await h.cleanup(root, closables.splice(0))
    root = h.tmpRoot('reread')
    r = await scenario(root, closables)
  }
  const { a1, b, feed, seen, stale, owner, honest, second, alice, bob } = r
  report.check('устройство Боба догнало историю разом', seen.jumped)
  report.note('открытый вид отдаёт прежние записи вместо новых: ' + stale)

  report.step('2. Что видит приложение на устройстве Боба')
  report.check('во время догона списки устройств верны', seen.wrong === 0, 'чтений ' + seen.reads + ', неверных ' + seen.wrong)
  const list = await devices(b)
  report.check('в списке все три устройства, каждое под своим ключом', list.length === owner.size && honest(list))
  report.check('второе устройство Алисы в списке принято', deviceState(list, hex(second.keyPair.publicKey)) === 'active')
  const found = await Promise.all([...owner].map(async ([key, device]) => {
    const entry = await readOne(b, 'device/' + key)
    return entry !== null && entry.key === 'device/' + key && entry.value.device === device
  }))
  report.check('запись о каждом устройстве находится по ключу', found.every(Boolean))
  const people = (await members(b)).map((m) => m.key).sort()
  report.check('в участниках Алиса и Боб', people.join() === [alice, bob].map((p) => hex(p.identityPublicKey)).sort().join())
  // Хвост переставили посреди чтения. Поймать это настоящей перестановкой нельзя, поэтому первые снимки портим сами
  const { view } = b
  let spoiled = 0
  const spoil = (times) => {
    spoiled = 0
    view.snapshot = function (...args) {
      const snap = Object.getPrototypeOf(view).snapshot.apply(this, args)
      if (spoiled++ < times) {
        snap.createReadStream = () => {
          throw Object.assign(new Error('snapshot at index 13 not available (max compat length 9)'), { code: 'SNAPSHOT_NOT_AVAILABLE' })
        }
      }
      return snap
    }
  }
  spoil(3)
  const calmly = await devices(b).catch((err) => err.code)
  report.check('хвост переставили посреди чтения: база читается заново', honest(calmly) && calmly.length === owner.size && spoiled === 4, 'снимков ' + spoiled)
  spoil(Infinity)
  const never = await devices(b).catch((err) => err.code)
  delete view.snapshot
  report.check('но не без конца: если не выходит, чтение отвечает ошибкой', never === 'SNAPSHOT_NOT_AVAILABLE', 'снимков ' + spoiled)
  const texts = async (chat) => (await messages(chat)).map((m) => m.key + ' ' + m.text)
  const [atAlice, atBob] = [await texts(a1), await texts(b)]
  report.check('сообщения те же и в том же порядке, что у Алисы', atBob.length === LATER + 1 && atBob.join('|') === atAlice.join('|'))
  await feed.update()
  const shown = (await feed.read({ limit: 1000 })).map((m) => m.text).sort()
  const sent = (await messages(a1)).map((m) => m.text).sort()
  report.check('в ленте каждое сообщение один раз', shown.join('|') === sent.join('|'), shown.length + ' из ' + sent.length)

  await h.cleanup(root, closables)
}
