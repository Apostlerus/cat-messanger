// Общая часть модели: личность и её устройства в базе Autobase.
//
// На этой части стоят и чат (core/chat.js), и личная база человека (core/account.js).
// Перенесена из пробы (messenger-spike/lib/chat.js) и в ступени 1 жила в core/chat.js.
//
// В базе числится личность (ключ личности), а пишет устройство. Устройство входит само:
// кладёт запись со справкой «личность -> устройство -> ключ журнала этого устройства в этой базе».
// Любой участник проверяет справку у себя и принимает устройство в писатели.
//
// Порядок закрепляют все устройства участников (решение 7): каждое принятое устройство
// становится голосующим (индексатором).
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const Autobase = require('autobase')
const Hyperbee = require('hyperbee')
const IdentityKey = require('keet-identity-key')
const b4a = require('b4a')

const hex = (buf) => b4a.toString(buf, 'hex')
const unhex = (str) => b4a.from(str, 'hex')
const isKey = (str) => typeof str === 'string' && /^[0-9a-f]{64}$/.test(str)

// Имя человека: как он назвал себя или как его подписал собеседник. Длиннее этого не принимается
const MAX_NAME = 64
// Чего в имени быть не может: переводов строк и прочих управляющих знаков, а также знаков, меняющих
// направление письма, — ими имя можно нарисовать не таким, какое оно есть
const NAME_FORBIDDEN = /[\x00-\x1f\x7f-\x9f\u{200b}\u{200e}\u{200f}\u{2028}\u{2029}\u{202a}-\u{202e}\u{2066}-\u{2069}]/u
// Пробелы всех видов по краям. Набор выписан явно, чтобы проверка была одинаковой на любом движке
const NAME_EDGE =
  /^[ \xa0\u{1680}\u{2000}-\u{200a}\u{202f}\u{205f}\u{3000}\u{feff}]|[ \xa0\u{1680}\u{2000}-\u{200a}\u{202f}\u{205f}\u{3000}\u{feff}]$/u

// Годится ли строка в имена. Проверка стоит в apply, поэтому одинакова у всех
const isName = (name) =>
  typeof name === 'string' && name.length > 0 && name.length <= MAX_NAME && !NAME_FORBIDDEN.test(name) && !NAME_EDGE.test(name)

// Приводит набранное человеком к виду имени: любые пробелы и переводы строк подряд — один пробел, края обрезаны.
// В apply не вызывается
const cleanName = (text) => String(text === null || text === undefined ? '' : text).replace(/\s+/gu, ' ').trim()

// Какая из двух записей имени новее: позже по времени, а при равном времени — с большим именем.
// Сравнение не зависит от того, в каком порядке записи пришли
const nameNewer = (a, b) => a.ts > b.ts || (a.ts === b.ts && a.name > b.name)

// Запись имени в вид: { name, ts }. Имя меняют с разных устройств, и не всегда они при этом на связи,
// поэтому побеждает не последняя запись в общем порядке, а самая поздняя по времени (см. nameNewer).
// Итог один при любом порядке записей, и устройство с устаревшими сведениями новое имя не затрёт.
// Пустое имя — «имени нет»: запись остаётся, чтобы более старая не вернула прежнее имя
async function putName(view, key, op) {
  if (op.name !== '' && !isName(op.name)) return
  if (!Number.isSafeInteger(op.ts) || op.ts < 0) return
  const next = { name: op.name, ts: op.ts }
  const old = await view.get(key)
  if (old !== null && !nameNewer(next, old.value)) return
  await view.put(key, next)
}

// Вид базы: таблица ключ -> значение. Общие для чата и личной базы записи:
//   meta/init            кто создал базу
//   member/<личность>    { role, devices }
//   device/<журнал>      { identity, device, indexer, revoked, since }
function openView(store) {
  return new Hyperbee(store.get('view'), {
    extension: false,
    keyEncoding: 'utf-8',
    valueEncoding: 'json'
  })
}

// Справка должна доказывать, что данные data подписало устройство личности. В базе data — ключ журнала
// (журнал принадлежит этому устройству), в звонке — отпечаток соединения (core/calls.js).
// Возвращает { identity, device } или null.
function verifyProof(proofHex, data) {
  if (typeof proofHex !== 'string') return null
  let info = null
  try {
    info = IdentityKey.verify(unhex(proofHex), data)
  } catch {
    return null
  }
  if (info === null) return null
  return { identity: hex(info.identityPublicKey), device: hex(info.devicePublicKey) }
}

// Собирает функцию apply. Записи об устройствах (init, join, revoke, set-indexer) обрабатываются
// здесь и одинаковы у всех баз. handlers — операции самой базы: тип записи -> функция
// (op, { view, node, writer, identity, device }). Их вызывают только для принятого устройства.
//
// apply обязана быть детерминированной: Autobase отменяет и применяет записи заново,
// когда порядок меняется. Поэтому она читает и пишет только view.
function createApply(handlers = {}) {
  return async function apply(nodes, view, host) {
    for (const node of nodes) {
      const op = node.value
      if (!op || typeof op.type !== 'string') continue
      const writer = hex(node.from.key)

      // Первая запись базы: создатель предъявляет справку и становится админом
      if (op.type === 'init') {
        if ((await view.get('meta/init')) !== null) continue
        const who = verifyProof(op.proof, node.from.key)
        if (who === null) continue
        await view.put('meta/init', { by: who.identity })
        await view.put('member/' + who.identity, { role: 'admin', devices: 1 })
        await view.put('device/' + writer, { ...who, indexer: true, since: 0 })
        continue
      }

      // Вход устройства. Приходит от журнала, который ещё не писатель (режим optimistic),
      // поэтому запись обязана проверять сама себя: справка -> личность -> участник базы
      if (op.type === 'join') {
        const who = verifyProof(op.proof, node.from.key)
        if (who === null) continue
        const member = await view.get('member/' + who.identity)
        if (member === null) continue
        if ((await view.get('device/' + writer)) !== null) continue

        // Голосует каждое устройство
        await host.addWriter(node.from.key, { indexer: true })
        // since: сколько сообщений было в базе к моменту входа. Всё, что раньше, для этого
        // устройства — история: оно получило её разом, а не по мере написания
        const count = await view.get('meta/count')
        await view.put('device/' + writer, { ...who, indexer: true, since: count === null ? 0 : count.value })
        await view.put('member/' + who.identity, {
          ...member.value,
          devices: member.value.devices + 1
        })
        continue
      }

      // Всё остальное принимается только от уже принятого устройства
      const author = await view.get('device/' + writer)
      if (author === null || author.value.revoked) continue
      const identity = author.value.identity

      // Отзыв устройства и передача голоса: человек распоряжается только своими устройствами
      if (op.type === 'revoke' || op.type === 'set-indexer') {
        const target = isKey(op.writer) ? await view.get('device/' + op.writer) : null
        if (target === null || target.value.revoked || target.value.identity !== identity) continue
        const key = unhex(op.writer)

        if (op.type === 'revoke') {
          if (!host.removeable(key)) continue // последнее голосующее устройство убрать нельзя
          await host.removeWriter(key)
          await view.put('device/' + op.writer, { ...target.value, indexer: false, revoked: true })
          continue
        }

        const indexer = op.indexer === true
        if (target.value.indexer === indexer) continue
        if (!indexer && !host.removeable(key)) continue
        await host.addWriter(key, { indexer })
        await view.put('device/' + op.writer, { ...target.value, indexer })
        continue
      }

      if (Object.hasOwn(handlers, op.type)) {
        await handlers[op.type](op, { view, node, writer, identity, device: author.value.device })
      }
    }
  }
}

// Открывает базу. key = null создаёт новую.
//   store    хранилище этой базы. Если баз в одном хранилище несколько, каждой нужно своё
//            пространство имён (store.namespace): без него вторая база не открывается
//   wakeup   общий на все базы протокол «пробуждения» (protomux-wakeup): по нему другие устройства
//            узнают, что в базе появился новый журнал, например журнал входящего устройства
async function openBase(store, { key = null, encryptionKey, ackInterval = 1000, wakeup, apply } = {}) {
  if (!encryptionKey) throw new Error('Базу без ключа шифрования открыть нельзя')
  const base = new Autobase(store, key, {
    open: openView,
    apply,
    optimistic: true,
    valueEncoding: 'json',
    encryptionKey,
    ackInterval,
    wakeup
  })
  await base.ready()
  return base
}

// Справка для этой базы: устройство подписывает ключ своего журнала в ней
function baseProof(base, device) {
  return hex(IdentityKey.attestData(base.local.key, device.keyPair, device.proof))
}

// device: { keyPair, proof } — ключи устройства и справка личности о нём
const ops = {
  init: (base, device) => ({ type: 'init', proof: baseProof(base, device) }),
  join: (base, device) => ({ type: 'join', proof: baseProof(base, device) }),
  // writerKey: ключ журнала устройства в этой базе (base.local.key на том устройстве)
  revoke: (writerKey) => ({ type: 'revoke', writer: hex(writerKey) }),
  setIndexer: (writerKey, indexer) => ({ type: 'set-indexer', writer: hex(writerKey), indexer })
}

// Устройство само входит в базу
async function join(base, device) {
  await base.append(ops.join(base, device), { optimistic: true })
}

// Записи вида с ключами prefix/...; fixed = запись закреплена большинством голосующих
// и больше не изменится. Признак один: место записи в журнале вида меньше закреплённой длины
async function readAll(base, prefix) {
  const signed = base.view.core.signedLength
  const out = []
  for await (const entry of base.view.createReadStream({ gte: prefix + '/', lt: prefix + '0' })) {
    out.push({ key: entry.key.slice(prefix.length + 1), seq: entry.seq, fixed: entry.seq < signed, ...entry.value })
  }
  return out
}

const devices = (base) => readAll(base, 'device')
const members = (base) => readAll(base, 'member')

// В каком состоянии устройство (ключ устройства, hex) в базе, по списку devices(base).
// У устройства в базе обычно один журнал; если их несколько, берётся «самое живое» состояние.
//   absent    записей нет: устройство в эту базу не входило
//   joining   вошло, вход ещё не закреплён
//   active    вошло, вход закреплён
//   revoking  отозвано, отзыв ещё не закреплён: устройство пока может писать
//   revoked   отозвано, отзыв закреплён
function deviceState(list, device) {
  const records = list.filter((d) => d.device === device)
  if (records.length === 0) return 'absent'
  const alive = records.filter((d) => !d.revoked)
  if (alive.length > 0) return alive.some((d) => d.fixed) ? 'active' : 'joining'
  return records.every((d) => d.fixed) ? 'revoked' : 'revoking'
}

module.exports = {
  createApply,
  openBase,
  ops,
  join,
  readAll,
  devices,
  members,
  deviceState,
  verifyProof,
  hex,
  unhex,
  isKey,
  isName,
  cleanName,
  nameNewer,
  putName,
  MAX_NAME
}
