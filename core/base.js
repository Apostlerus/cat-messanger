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
// становится голосующим (индексатором). Исключение — группа (core/groupbase.js): там голосует одно,
// создавшее базу.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const Autobase = require('autobase')
const Hyperbee = require('hyperbee')
const Hypercore = require('hypercore')
const IdentityKey = require('keet-identity-key')
const crypto = require('hypercore-crypto')
const { ProofEncoding } = require('keet-identity-key/lib/encoding')
const c = require('compact-encoding')
const b4a = require('b4a')
const { VALUE } = require('./strict')
require('./moves')
const { t } = require('./lang')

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
// Вне apply вид читают только через readView, readOne и readAll (почему — см. readView)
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

// Через кого подключено устройство, предъявившее справку: ключи устройств (hex) от первого, которому
// справку выдала сама личность, до него самого. Каждое выдало справку следующему.
// Подписей не сверяет: справку сначала проверяют через verifyProof
function proofChain(proofHex) {
  return c.decode(ProofEncoding, unhex(proofHex)).chain.map((link) => hex(link.publicKey))
}

// Собирает функцию apply. Записи об устройствах (init, join, revoke, set-indexer) обрабатываются
// здесь и одинаковы у всех баз. handlers — операции самой базы: тип записи -> функция
// (op, { view, host, node, writer, identity, device }). Их вызывают только для принятого устройства.
//
// rules — чем порядок приёма устройств в этой базе отличается от общего. Есть у личной базы
// (core/account.js), где действует только после смены ключа, и у группы (core/groupbase.js):
//   init(view, op, { who, chain, node, writer })
//                                    что ещё записать при создании: { meta, device } — добавки к записям
//                                    meta/init и device/<журнал>, role — кем числится создатель, если не
//                                    админом; null — запись не годится, базы ещё нет
//   join(view, { who, chain })       добавка к записи device/<журнал>; null — устройство не впускать
//   revokes(view)                    бывает ли в этой базе отзыв и передача голоса
//   silent                           вошедшее устройство не голосует
//
// apply обязана быть детерминированной: Autobase отменяет и применяет записи заново,
// когда порядок меняется. Поэтому она читает и пишет только view.
function createApply(handlers = {}, rules = null) {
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
        const extra = rules === null ? {} : await rules.init(view, op, { who, chain: proofChain(op.proof), node, writer })
        if (extra === null) continue
        await view.put('meta/init', { by: who.identity, ...extra.meta })
        await view.put('member/' + who.identity, { role: extra.role || 'admin', devices: 1 })
        await view.put('device/' + writer, { ...who, indexer: true, since: 0, ...extra.device })
        continue
      }

      // Вход устройства. Приходит от журнала, который ещё не писатель (режим optimistic),
      // поэтому запись обязана проверять сама себя: справка -> личность -> участник базы
      if (op.type === 'join') {
        const who = verifyProof(op.proof, node.from.key)
        if (who === null) continue
        // Вход в другую базу. Журнал с ним переписал сюда тот, кто знает ключ обеих: слова человека встали бы
        // в переписку, которую он не видел. Сборки до 0.24.2 базу в этой записи не называли
        if (op.base !== undefined && op.base !== hex(host.key)) continue
        const member = await view.get('member/' + who.identity)
        if (member === null) continue
        if ((await view.get('device/' + writer)) !== null) continue
        const extra = rules === null ? {} : await rules.join(view, { who, chain: proofChain(op.proof) })
        if (extra === null) continue

        // Голосует каждое устройство, а в группе — только создавшее базу
        const indexer = rules === null || rules.silent !== true
        await host.addWriter(node.from.key, { indexer })
        // since: сколько сообщений было в базе к моменту входа. Всё, что раньше, для этого
        // устройства — история: оно получило её разом, а не по мере написания
        const count = await view.get('meta/count')
        await view.put('device/' + writer, { ...who, indexer, since: count === null ? 0 : count.value, ...extra })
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
        if (rules !== null && !(await rules.revokes(view))) continue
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
        await handlers[op.type](op, { view, host, node, writer, identity, device: author.value.device })
      }
    }
  }
}

// Открывает базу. key = null создаёт новую.
//   store    хранилище этой базы. Если баз в одном хранилище несколько, каждой нужно своё
//            пространство имён (store.namespace): без него вторая база не открывается
//   ackInterval  промежуток между голосами, мс. 0 — сами голоса не идут: так устроены модели в проверках
//   fastForward  брать готовый вид базы у тех, кто его подписал, а не считать самому по журналам. Быстрее, но
//            подписывают его голосующие, и в группе это одно устройство: его хозяин мог бы приписать другому слова,
//            которых тот не писал, или назвать ведущим не того. Поэтому готовому виду верим только в личной базе,
//            где все голосующие — свои (проверка: test/strict.js)
//   wakeup   общий на все базы протокол «пробуждения» (protomux-wakeup): по нему другие устройства
//            узнают, что в базе появился новый журнал, например журнал входящего устройства
async function openBase(store, { key = null, encryptionKey, ackInterval = 1000, fastForward = false, wakeup, apply } = {}) {
  if (!encryptionKey) throw new Error(t('Базу без ключа шифрования открыть нельзя'))
  const base = new Autobase(store, key, {
    open: openView,
    apply,
    optimistic: true,
    valueEncoding: VALUE,
    encryptionKey,
    ackInterval,
    fastForward,
    wakeup
  })
  await base.ready()
  base.on('update', () => countOwnVote(base))
  countOwnVote(base)
  if (ackInterval > 0) keepVoting(base, ackInterval)
  askForWriters(base)
  return base
}

// Сколько ждать, пока база закроется сама, мс
const CLOSE_WAIT = 2000

// Закрывает базу. Autobase сначала доделывает начатое, а оно может ждать записи, которой здесь нет, и не кончиться никогда.
// Тогда закрываем журналы под ней: ожидание обрывается, и база закрывается следом. Ни запуск Kot, ни выход из него
// из-за одной базы стоять не должны
async function closeBase(base) {
  const closing = base.close().then(() => true, () => true)
  if (await within(closing, CLOSE_WAIT)) return
  await within(Promise.all([base.store.close().catch(() => {}), closing]), CLOSE_WAIT)
}

// Ждёт не дольше ms; null — не дождались
function within(promise, ms) {
  let timer = null
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

// Через сколько тишины в базе спрашивать о журналах, мс
const ASK_AFTER = 300

// Спрашивает у каждого, с кем базу соединила сеть, какие журналы в ней он знает.
//
// Журнал вошедшего устройства, пока его вход не закреплён, из самой базы не виден: о нём говорят по протоколу
// пробуждения. Сам Autobase 7.28.2 говорит о нём один раз, когда другой начинает качать вид базы, и если база
// открылась на уже готовом соединении (ключ сменили, чат пришёл с другого своего устройства), этот раз можно
// пропустить: журнала не видно, пока хозяин снова не напишет. Ответить на вопрос Autobase умеет, а задать его —
// дело того, кто базу открыл. Проверка: test/chatkey.js, шаг 9.
//
// Спрашивать сразу нельзя. Если запись «вошёл» пришла раньше истории, по которой видно, что входящего звали,
// Autobase её отвергает и сам к ней не возвращается (test/multi.js, шаг 15, перестаёт сходиться). Поэтому вопрос
// уходит, когда база не пуста и затихла, и повторяется, только если она с прошлого вопроса выросла
function askForWriters(base) {
  const { key, discoveryKey } = base.wakeupCapability
  const asked = new WeakMap() // узел сети → длина базы, при которой его спросили
  let timer = null
  const ask = () => {
    if (base.closing || base.length === 0) return
    for (const peer of session.peers) {
      if (!peer.active || asked.get(peer) === base.length) continue
      asked.set(peer, base.length)
      session.lookup(peer)
    }
  }
  const later = () => {
    clearTimeout(timer)
    timer = setTimeout(ask, ASK_AFTER)
  }
  const session = base.wakeupProtocol.session(key, {
    discoveryKey,
    onpeeractive(peer) {
      asked.delete(peer)
      later()
    }
  })
  base.on('update', later)
  // С кем соединились, пока база открывалась
  later()
  base.once('close', () => {
    clearTimeout(timer)
    session.destroy()
  })
}

// Возвращает в счёт подписи самого этого устройства.
//
// Порядок закреплён, когда его подписало большинство. Подписи каждого голосующего Autobase ведёт
// отдельно и на время догона истории ставит этот счёт на паузу. Если устройство вошло в базу посреди
// догона, на паузу попадает и счёт его собственных подписей, а снять её Autobase 7.28.2 забывает
// (resume в autobase/lib/apply-state.js пропускает своё устройство). До перезапуска такое устройство
// не замечает, что большинство собрано: у собеседника уже ✓✓, а у него ✓.
// Открытого способа снять паузу нет, поэтому здесь внутреннее поле Autobase. Если оно исчезнет
// с обновлением, эта функция ничего не сделает, а случай поймает проверка (test/votes.js)
function countOwnVote(base) {
  const own = base._applyState && base._applyState.localCheckpoint
  if (own && own.paused === true) own.resume()
}

// Сколько толчков подряд устройство делает, пока в виде ничего не меняется. Нужно обычно два на двоих,
// по одному от каждого; запас — на встречные толчки. Без предела двое из четырёх, у которых большинства
// нет и не будет, толкали бы друг друга вечно
const NUDGES = 4

// Есть ли в виде записи, которых большинство голосующих ещё не закрепило
const pending = (base) => base.view.core.signedLength < base.view.core.length

// Толчок остановившемуся голосованию: пустая запись от этого устройства. Возвращает, была ли она нужна.
//
// Autobase сам решает, полезен ли ещё один голос. Если два устройства дважды подряд проголосовали
// одновременно, не видя голоса друг друга, оба считают следующий голос бесполезным и молчат, хотя
// ничего не закреплено: сообщения стоят без ✓✓, пока кто-нибудь не напишет ещё. Пустая запись
// заменяет такое сообщение, в чате её не видно.
// Если последняя запись базы — своя и других нет, толкать нечего: нужен голос кого-то ещё
async function nudge(base) {
  if (!base.ackable || !base.writable || !pending(base)) return false
  if (base.heads().every((head) => b4a.equals(head.key, base.local.key))) return false
  await base.append(null)
  return true
}

// Которым по счёту этому устройству толкать. Одновременные толчки — такие же встречные голоса, и от них
// голосование стоит дальше. Поэтому очередь не случайная: её задаёт место своей последней записи среди
// последних записей базы, а их список у всех устройств один и тот же. Кто уже толкал, пропускает вперёд
// тех, кто толкал меньше (keepVoting): иначе двое обменивались бы толчками, а третий так и молчал бы
function turn(base) {
  const place = base.heads().findIndex((head) => b4a.equals(head.key, base.local.key))
  return place === -1 ? 0 : place
}

// Следит за голосованием, пока база открыта. Толкает, только когда в базе тихо дольше, чем Autobase
// ждёт между своими голосами (не больше 2 1/3 промежутка, autobase/lib/timer.js)
function keepVoting(base, interval) {
  let timer = null
  let busy = false
  let state = ''
  let done = 0 // сколько толчков сделано при нынешнем состоянии вида

  const tick = async () => {
    timer = null
    if (busy || base.closing || done === NUDGES) return
    busy = true
    try {
      if (await nudge(base)) done++
    } catch {
      // База закрывается или устройство отозвано: толкать больше незачем
    } finally {
      busy = false
    }
  }
  const wait = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (base.closing || !pending(base)) return
    const now = base.view.core.signedLength + '/' + base.view.core.length
    if (now !== state) {
      state = now
      done = 0
    }
    if (done === NUDGES) return
    timer = setTimeout(tick, interval * (2.5 + 2 * (turn(base) + done) + Math.random()))
    if (timer.unref) timer.unref()
  }

  base.on('update', wait)
  base.once('close', () => clearTimeout(timer))
  wait()
}

// Справка для этой базы: устройство подписывает ключ своего журнала в ней
function baseProof(base, device) {
  return hex(IdentityKey.attestData(base.local.key, device.keyPair, device.proof))
}

// device: { keyPair, proof } — ключи устройства и справка личности о нём
const ops = {
  init: (base, device) => ({ type: 'init', proof: baseProof(base, device) }),
  // base — в какую базу входят: журнал с этой записью не годится ни для какой другой (с 0.24.2)
  join: (base, device) => ({ type: 'join', proof: baseProof(base, device), base: hex(base.key) }),
  // writerKey: ключ журнала устройства в этой базе (base.local.key на том устройстве)
  revoke: (writerKey) => ({ type: 'revoke', writer: hex(writerKey) }),
  setIndexer: (writerKey, indexer) => ({ type: 'set-indexer', writer: hex(writerKey), indexer })
}

// Устройство само входит в базу
async function join(base, device) {
  await base.append(ops.join(base, device), { optimistic: true })
}

// Сколько раз читать вид заново, если хвост переставляют под рукой
const REREADS = 5

// Читает вид базы: fn получает снимок вида и читает из него что нужно.
//
// Сам base.view читать нельзя. Он живёт всё время, пока база открыта, и держит прочитанные записи
// в памяти, а забывает их только по событию truncate. Когда устройство возвращается на связь, а в базу
// тем временем вошло ещё одно, Autobase догоняет историю разом и переносит вид на другой журнал:
// записи на прежних местах меняются, а события truncate нет. До перезапуска base.view отдаёт
// прежние записи вместо новых: устройство пропадает из списка, а другое стоит в нём дважды.
// У снимка память своя и пустая, поэтому он читает то, что на диске (проверка: test/reread.js).
//
// База может переставить хвост, пока его читают: снимок обрезается вместе с ним, и hypercore отвечает
// SNAPSHOT_NOT_AVAILABLE. Это не сбой: читаем заново, со свежего снимка, поэтому fn вызывается и по нескольку раз.
// Иначе ошибку получил бы тот, кто ждал, а чат, который в эту минуту открывают, пропал бы до следующего запуска
async function readView(base, fn) {
  for (let left = REREADS; ; left--) {
    const view = base.view.snapshot()
    try {
      await view.ready()
      return await fn(view)
    } catch (err) {
      if (err.code !== 'SNAPSHOT_NOT_AVAILABLE' || left === 0) throw err
    } finally {
      await view.close().catch(() => {})
    }
  }
}

// Одна запись вида по её полному ключу: { seq, key, value } или null
const readOne = (base, key) => readView(base, (view) => view.get(key))

// Записи вида с ключами prefix/...; fixed = запись закреплена большинством голосующих
// и больше не изменится. Признак один: место записи в журнале вида меньше закреплённой длины
async function readAll(base, prefix) {
  // Читаем до снимка: значение может только вырасти, а меньшее безопасно
  const signed = base.view.core.signedLength
  return readView(base, async (view) => {
    const out = []
    for await (const entry of view.createReadStream({ gte: prefix + '/', lt: prefix + '0' })) {
      out.push({ key: entry.key.slice(prefix.length + 1), seq: entry.seq, fixed: entry.seq < signed, ...entry.value })
    }
    return out
  })
}

const devices = (base) => readAll(base, 'device')
const members = (base) => readAll(base, 'member')

// Журнал устройства (writer — его ключ, hex) мимо вида базы, только для чтения. Закрывает тот, кто открыл
function openLog(base, writer) {
  return base.store.get({
    key: unhex(writer),
    writable: false,
    compat: false,
    active: false,
    encryption: base.getWriterEncryption()
  })
}

// Открывает журнал устройства, отдаёт его fn и закрывает
async function readLog(base, writer, fn) {
  const core = openLog(base, writer)
  try {
    await core.ready()
    return await fn(core)
  } finally {
    await core.close().catch(() => {})
  }
}

// Запись журнала с номером number, считая с единицы, как в имени сообщения (журнал:номер, см. putEntry
// в core/chat.js). Подписей не сверяет. null — на этом диске её ещё нет, {} — есть, но составлена неверно.
// wait — ждать её из сети
async function nodeAt(core, number, { wait = false } = {}) {
  const block = await core.get(number - 1, { wait })
  if (block === null) return null
  try {
    return JSON.parse(b4a.toString(await Autobase.decodeValue(block))) || {}
  } catch {
    return {}
  }
}

// Первая запись журнала: с ней устройство вошло в базу или создало её. Подписей не сверяет.
// null — на этом диске её ещё нет. wait — ждать её из сети, сколько понадобится
const readFirst = (base, writer, opts) => readLog(base, writer, (core) => nodeAt(core, 1, opts))

// Запись журнала устройства с номером number, если она уже на этом диске; иначе null
const readNode = (base, writer, number) => readLog(base, writer, (core) => nodeAt(core, number))

// То же, но запись, которой на диске нет, ждёт из сети: пока не получит или пока не вызовут stop().
// done — обещание записи; null — ожидание остановили или журнал не открылся
function fetchNode(base, writer, number) {
  const core = openLog(base, writer)
  let range = null
  let stopped = false
  const done = (async () => {
    try {
      await core.ready()
      if (stopped) return null
      range = core.download({ start: number - 1, end: number })
      await range.done()
      return stopped ? null : await nodeAt(core, number)
    } catch {
      return null
    } finally {
      await core.close().catch(() => {})
    }
  })()
  return {
    done,
    stop() {
      stopped = true
      if (range !== null) range.destroy()
    }
  }
}

// Докачивает журналы базы до той записи, до которой дошёл её вид. Обычно на диске уже всё, и делать нечего. Пробелы
// остались у устройств, которые до 0.24.2 догоняли историю готовым видом: в нём журналов нет. А теперь каждый считает
// вид сам, и новому устройству нужны журналы целиком: если на связи только мы, взять их больше не у кого.
// Возвращает { done, stop }: done — обещание, что скачано всё
function fetchLogs(base) {
  const ranges = new Set()
  const cores = new Set()
  let stopped = false
  const whole = async ({ key, value: { length } }) => {
    const core = openLog(base, hex(key))
    cores.add(core)
    try {
      await core.ready()
      if (stopped || length === 0 || (await core.has(0, length))) return
      const range = core.download({ start: 0, end: length })
      ranges.add(range)
      await range.done()
    } finally {
      cores.delete(core)
      await core.close().catch(() => {})
    }
  }
  const done = (async () => {
    const list = []
    for await (const entry of base.system.list()) list.push(entry)
    await Promise.all(list.map((entry) => whole(entry)))
    return !stopped
  })().catch(() => false)
  return {
    done,
    async stop() {
      stopped = true
      for (const range of ranges) range.destroy()
      for (const core of cores) await core.close().catch(() => {})
      await done
    }
  }
}

// Журналы вида, с которых Autobase начинает каждую базу, пока не прочла ни одной записи. Они так и остаются на диске,
// пустыми. Открывает он их, только когда базу открывают впервые, поэтому узнать их можно лишь по именам
// (_createManifest в autobase/lib/store.js). Если базу стереть, а их оставить, заново она не откроется
const VIEWS = ['_system', '_encryption', 'view']
function blankViews(base) {
  return VIEWS.map((name) =>
    Hypercore.key({
      version: 1,
      hash: 'blake2b',
      prologue: { hash: crypto.hash([base.key, b4a.from(name)]), length: 0 },
      allowPatch: true,
      quorum: 0,
      signers: [],
      userData: null,
      linked: null
    })
  )
}

// Отпечатки (hex) всех журналов открытой базы в хранилище: устройств, вида и служебных. По ним базу стирают
// с диска (core/erased.js)
async function logsOf(base) {
  const out = new Set([hex(base.discoveryKey), hex(base.local.discoveryKey)])
  for (const key of blankViews(base)) out.add(hex(crypto.discoveryKey(key)))
  for (const core of base.store.sessions) if (core.opened && core.discoveryKey) out.add(hex(core.discoveryKey))
  for (const { key } of await devices(base)) out.add(hex(crypto.discoveryKey(unhex(key))))
  return out
}

// Сколько записей в журнале устройства, по сведениям этого диска
const logLength = (base, writer) => readLog(base, writer, (core) => core.length)

// Через кого подключены устройства, принятые в базу: Map «журнал -> цепочка» (см. proofChain).
// В записях вида её нет, поэтому она берётся из первой записи журнала: это справка, с которой
// устройство вошло. Чего на этом диске ещё нет, того нет и в ответе
async function readChains(base, list) {
  const out = new Map()
  for (const d of list) {
    try {
      const op = await readFirst(base, d.key)
      const chain = op === null ? [] : proofChain(op.proof)
      if (chain[chain.length - 1] === d.device) out.set(d.key, chain)
    } catch {
      // Запись не та: через кого подключено устройство, неизвестно
    }
  }
  return out
}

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
  closeBase,
  within,
  nudge,
  ops,
  join,
  readOne,
  readAll,
  devices,
  members,
  readView,
  deviceState,
  readFirst,
  readNode,
  fetchNode,
  fetchLogs,
  openLog,
  nodeAt,
  logLength,
  logsOf,
  readChains,
  verifyProof,
  proofChain,
  hex,
  unhex,
  isKey,
  isName,
  cleanName,
  NAME_FORBIDDEN,
  NAME_EDGE,
  nameNewer,
  putName,
  MAX_NAME
}
