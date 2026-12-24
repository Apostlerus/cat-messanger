// Лента устройства: в каком порядке сообщения показываются на этом устройстве.
//
// Решение 8: показываем в порядке прихода. Сообщение встаёт в конец ленты, когда устройство
// увидело его впервые, и больше не двигается, как бы ни менялся общий порядок в базе.
// Лента лежит на диске этого устройства (core/localdb.js) и в общую базу не попадает,
// поэтому у разных устройств ленты могут различаться.
//
// Лента обновляется по изменениям, а не перечитыванием всего чата. На это работают два факта:
//
//   1. Закреплённая часть общего порядка не меняется никогда. Сколько сообщений закреплено
//      и учтено, лента помнит (state.fixed) и больше их не читает.
//   2. Незакреплённый хвост меняется только через перестановку, а о ней Autobase сообщает:
//      вид обрезается (событие truncate, растёт счётчик fork) и дописывается заново.
//      Нет перестановки — читаем только новые сообщения. Была — сверяем хвост целиком.
//
// У чата бывает несколько баз: при смене ключа заводится новая (core/lineage.js), а лента у них одна.
// Сообщения в неё идут из всех баз, и у каждой свой счёт просмотренного. Порядок прихода при этом
// не страдает: сообщения новой базы ждут, пока дойдут те, что были в прежней до смены ключа.
//
// Записи в хранилище устройства (prefix = feed/<чат>/):
//   state          { fixed, count, signed, next, size, maxTs }: первые три — счёт первой базы чата,
//                  остальные — общие на всю ленту
//   b/<база>/state счёт остальных баз: { fixed, count, signed }
//   e/<место>      запись ленты: сообщение, когда оно пришло, история ли это. base — ключ базы, если она не первая
//   t/<имя>        место в ленте для сообщения из незакреплённого хвоста первой базы
//   b/<база>/t/<имя>  то же для остальных
//   p/<место>      что с картинкой сообщения: 'wanted' — ещё не скачана, 'bad' — скачана, но негодна.
//                  Записи нет — картинка лежит на диске. Сами картинки хранит core/pictures.js
//   f/<место>      что с файлом или голосовым сообщения (core/attach.js): 'idle' — не скачан и сам не скачается
//                  (большой файл), 'auto' — скачивается сам, 'asked' — человек попросил скачать, 'bad' — негоден.
//                  Записи нет — лежит на диске
//   l/<место>      картинка превью ссылки (core/preview.js): JPEG строкой base64. В записи ленты только её размеры
//   c/<место>      вид карточки сообщения (core/cards.js): todo, remind или secret. По этим отметкам
//                  напоминания находятся, не читая всю ленту
//   cuts           [[журнал, число]]: сколько записей отозванных устройств считается (cut)
//   withheld       [журнал, …]: журналы чужаков, записи которых лежат в ленте, но не показываются (withhold)
//   read           первое место ленты, которое человек на этом устройстве ещё не видел
// Ответы, правка, удаление и реакции (core/notes.js):
//   a/<место>      заметка о другом сообщении: { of, base? }. Своего места в показе у неё нет, но место
//                  в ленте она занимает: по нему её находят, когда база её отвергает или закрепляет
//   x/<имя>/<место>  заметка о сообщении с этим именем: { id, identity, ts, kind, body | scope | cat, base? }
//   h/<имя>        сообщение убрано человеком только у себя, на этом устройстве
//   q/<место>      у сообщения с меткой заметки записи из журнала автора на диске ещё нет: её ждут из сети.
//                  Пока ждут, ответ показан текстом для старых сборок, а заметка не показана совсем
// Только в группе, где «дошло» считается не по закреплению, а по ответам других устройств (receipts):
//   d/<имя>        место своего сообщения, которого ещё никто не подтвердил
//   w/<журнал>     до какой записи чужого журнала лента дошла: это и есть ответ его хозяину
// Кто прочитал (core/reads.js):
//   y/<журнал>     { identity, steps }: что из чужого журнала человек на этом устройстве увидел и когда
//   z/<журнал>/<личность>  шаги [[from, to, ts], …]: что из своего журнала прочитал этот человек
const { msgKey, hex } = require('./chat')
const { openLog, nodeAt } = require('./base')
const notes = require('./notes')
const reads = require('./reads')
const { AUTO_FILE_BYTES } = require('./attach')
const { callOf } = require('./mentions')

// На столько часы собеседников могут расходиться, чтобы сообщение не считалось опоздавшим
const LATE_TOLERANCE = 60 * 1000

// Дальше этого непрочитанные не считаются: окну хватает «очень много»
const UNREAD_LIMIT = 1000

// Столько сообщения новой базы ждут прежних (см. HOLD в _ready). Дольше ждать нельзя: того, у кого они есть,
// может не быть в сети ещё долго
const HOLD = 15 * 1000

const posKey = (pos) => String(pos).padStart(10, '0')

// Сообщения общего порядка с номерами от from (включая) до to (не включая)
const range = (view, from, to) => view.createReadStream({ gte: msgKey(from), lt: msgKey(to) })

// Записывает заметку (core/notes.js) на место pos: что она такое и к какому сообщению.
//   m     { id, identity, ts } заметки; base — ключ её базы, null — первая
function putNote(batch, prefix, pos, m, note, base) {
  const value = { id: m.id, identity: m.identity, ts: m.ts, kind: note.kind }
  if (note.kind === 'edit') {
    value.body = note.body
    if (note.card !== undefined) value.card = note.card
    if (note.mentions !== undefined) value.mentions = note.mentions
  }
  if (note.kind === 'drop') value.scope = note.scope
  if (note.kind === 'react') {
    value.cat = note.cat
    value.cats = note.cats
  }
  const where = base === null ? {} : { base }
  batch.put(prefix + 'a/' + posKey(pos), { of: note.of, ...where })
  batch.put(prefix + 'x/' + note.of + '/' + posKey(pos), { ...value, ...where })
}

// Сообщение ответа, вложения, ссылки с превью, упоминания или карточки: что из записи автора идёт в запись ленты. Файлу или голосовому —
// ещё и отметка, скачивать ли их (f/): голосовое и небольшой файл скачиваются сами, большой — по просьбе.
// Карточке — отметка её вида (c/)
function putMessage(batch, prefix, pos, record, note) {
  record.text = note.body
  if (note.reply !== undefined) record.reply = note.reply
  if (note.file !== undefined) record.file = note.file
  if (note.voice !== undefined) record.voice = note.voice
  if (note.from !== undefined) record.from = note.from
  if (note.mentions !== undefined) record.mentions = note.mentions
  if (note.preview !== undefined) {
    const { image, ...preview } = note.preview
    record.preview = { ...preview, image: image === null ? null : { width: image.width, height: image.height } }
    if (image !== null) batch.put(prefix + 'l/' + posKey(pos), image.data)
  }
  if (note.card !== undefined) {
    record.card = note.card
    batch.put(prefix + 'c/' + posKey(pos), note.card.kind)
  }
  if (note.file !== undefined || note.voice !== undefined) {
    const auto = note.voice !== undefined || note.file.byteLength <= AUTO_FILE_BYTES
    batch.put(prefix + 'f/' + posKey(pos), auto ? 'auto' : 'idle')
  }
}

// Ответ, вложение, ссылка с превью, упоминание, карточка и сохранённое остаются в ленте сообщениями, остальное — заметки
// о других сообщениях
const MESSAGES = ['reply', 'attach', 'link', 'mention', 'card', 'kept']
const isMessage = (note) => MESSAGES.includes(note.kind)

// Одна база чата в ленте: что из неё уже просмотрено
class Source {
  //   first   первая ли это база чата на этом устройстве: её счёт лежит в общей записи ленты
  //   live    устройство уже было в чате, когда эта база появилась: её сообщения — не история
  //   after   чего ждать: [{ key, count }] — сколько сообщений было в прежней базе к смене ключа
  constructor(feed, base, { first = false, live = false, after = [] } = {}) {
    this.feed = feed
    this.base = base
    this.key = hex(base.key)
    this.first = first
    this.live = live
    this.after = after
    this.writer = hex(base.local.key) // журнал этого устройства в этой базе
    this.prefix = first ? feed.prefix : feed.prefix + 'b/' + this.key + '/'
    this.until = Date.now() + HOLD
    this.timer = null

    this.state = null // { fixed, count, signed }
    this.core = null // журнал вида, на события которого подписаны
    this.checked = false // хвост сверен с базой после открытия
    this.truncated = false // вид обрезался с прошлого обновления
    this.fork = -1

    this.onupdate = () => feed.update().catch(() => {})
    this.ontruncate = () => {
      this.truncated = true
    }
  }

  listen() {
    this.base.on('update', this.onupdate)
    // После быстрой перемотки вид приходит готовым состоянием, а не событиями обрезки
    this.base.on('fast-forward', this.ontruncate)
  }

  close() {
    clearTimeout(this.timer)
    this.base.off('update', this.onupdate)
    this.base.off('fast-forward', this.ontruncate)
    if (this.core !== null) this.core.off('truncate', this.ontruncate)
  }
}

// С какого места общего порядка человек в этой базе: первое из его устройств; Infinity — его здесь ещё нет
async function presentSince(view, identity) {
  let first = Infinity
  for await (const { value } of view.createReadStream({ gte: 'device/', lt: 'device0' })) {
    if (value.identity === identity) first = Math.min(first, value.since || 0)
  }
  return first
}

class Feed {
  // db: хранилище устройства. id: имя чата в хранилище. Базы чата добавляет add.
  // onchange({ added, removed, fixed }) вызывается после каждого изменения ленты.
  // receipts — своя личность, если о доставке судят по ответам других устройств (got); null — по закреплению
  // me — { identity, since, whole }: чьё это устройство и с какого времени оно ему служит; whole — всё, что написано в
  // чате с этого времени, обращено к нему, даже если сам он ещё не вошёл; null — не важно
  constructor(db, id, { onchange = null, now = Date.now, lateTolerance = LATE_TOLERANCE, receipts = null, me = null } = {}) {
    this.db = db
    this.prefix = 'feed/' + id + '/'
    this.onchange = onchange
    this.now = now
    this.lateTolerance = lateTolerance
    this.receipts = receipts
    this.me = me
    this.heard = new Map() // чужой журнал -> до какой его записи дошла лента
    this.unheard = new Map() // своё сообщение, которого ещё никто не подтвердил -> его место
    this.noted = new Set() // имена сообщений, о которых есть заметки
    this.hidden = new Set() // имена сообщений, убранных только у себя
    this.watched = new Map() // чужой журнал -> { identity, steps }: что из него увидел человек на этом устройстве
    this.readers = new Map() // свой журнал -> Map «личность -> шаги»: кто его прочитал

    this.state = null
    this.sources = []
    this.cuts = new Map() // журнал отозванного устройства -> сколько его записей считается
    this.withheld = new Set() // журналы чужаков: их записи не показываются (withhold)
    this.running = null
    this.again = false
    this.closed = false
    this.reads = 0 // сколько сообщений прочитано из базы за всё время; по нему проверки видят цену обновления
  }

  async ready() {
    this.state = (await this.db.get(this.prefix + 'state')) || {
      fixed: 0, // столько сообщений общего порядка закреплено и учтено в ленте
      count: 0, // столько сообщений общего порядка просмотрено
      signed: 0, // закреплённая длина вида на прошлом обновлении
      next: 0, // следующее свободное место в ленте
      size: 0, // сколько записей в ленте сейчас
      maxTs: 0 // самое позднее время написания среди записей ленты
    }
    this.cuts = new Map((await this.db.get(this.prefix + 'cuts')) || [])
    this.withheld = new Set((await this.db.get(this.prefix + 'withheld')) || [])
    for (const { key } of await this.db.range({ gte: this.prefix + 'x/', lt: this.prefix + 'x0' })) {
      this.noted.add(key.slice(this.prefix.length + 2, key.lastIndexOf('/')))
    }
    for (const { key } of await this.db.range({ gte: this.prefix + 'h/', lt: this.prefix + 'h0' })) {
      this.hidden.add(key.slice(this.prefix.length + 2))
    }
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'y/', lt: this.prefix + 'y0' })) {
      this.watched.set(key.slice(this.prefix.length + 2), value)
    }
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'z/', lt: this.prefix + 'z0' })) {
      const [writer, identity] = key.slice(this.prefix.length + 2).split('/')
      this._readersOf(writer).set(identity, value)
    }
    if (this.receipts === null) return
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'w/', lt: this.prefix + 'w0' })) {
      this.heard.set(key.slice(this.prefix.length + 2), value)
    }
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'd/', lt: this.prefix + 'd0' })) {
      this.unheard.set(key.slice(this.prefix.length + 2), value)
    }
  }

  _readersOf(writer) {
    if (!this.readers.has(writer)) this.readers.set(writer, new Map())
    return this.readers.get(writer)
  }

  // Делает с записями ленты то, что нельзя делать вместе с обновлением: ждёт его конца, а следующее — нашего.
  // Лента уже закрыта — ничего не делает и возвращает otherwise
  async _alone(fn, otherwise) {
    while (this.running !== null) await this.running.catch(() => {})
    if (this.closed) return otherwise
    const run = fn()
    this.running = run
      .catch(() => {})
      .finally(() => {
        this.running = null
        if (this.again && !this.closed) this.update().catch(() => {})
      })
    return run
  }

  // Какие из своих сообщений теперь подтверждены
  _confirmed(logs) {
    return [...this.unheard].filter(([id]) => {
      const [writer, number] = id.split(':')
      return Object.hasOwn(logs, writer) && Number(number) <= logs[writer]
    })
  }

  // Чужое устройство сказало, до какой записи каждого нашего журнала оно дошло: { журнал: число }.
  // Отмечает свои сообщения, которые до него дошли, и возвращает, сколько их
  async got(logs) {
    if (this._confirmed(logs).length === 0) return 0
    return this._alone(() => this._got(logs), 0)
  }

  async _got(logs) {
    const batch = this.db.batch()
    const list = this._confirmed(logs)
    for (const [id, pos] of list) {
      const entry = await this.db.get(this.prefix + 'e/' + posKey(pos))
      if (entry !== null) batch.put(this.prefix + 'e/' + posKey(pos), { ...entry, got: true })
      batch.del(this.prefix + 'd/' + id)
    }
    await batch.flush()
    for (const [id] of list) this.unheard.delete(id)
    return list.length
  }

  // Сколько записей отозванных устройств считать: Map «журнал -> число» (cutsOf в core/lineage.js). Остальные
  // в ленту не попадут. Хранится на диске: после запуска лента читает базы раньше, чем чат разберётся, кто отозван.
  // Что уже стоит в ленте, остаётся: иначе тот, кто украл устройство, объявил бы отозванными остальные
  // и стёр бы у собеседника их сообщения
  async cut(cuts) {
    const list = [...cuts].sort()
    if (JSON.stringify(list) === JSON.stringify([...this.cuts].sort())) return
    this.cuts = cuts
    const batch = this.db.batch()
    batch.put(this.prefix + 'cuts', list)
    await batch.flush()
  }

  // Журналы, записи которых не показываются: Set ключей журналов. Это для чата на двоих: лента читает базу сама
  // и запись чужака (sift в core/lineage.js) вносит раньше, чем чат его распознает. Решение о чужаке может перемениться,
  // когда придут другие базы чата, поэтому записи не стираются, а прячутся, пока журнал здесь числится. Хранится на
  // диске, как и cuts
  async withhold(writers) {
    const list = [...writers].sort()
    if (JSON.stringify(list) === JSON.stringify([...this.withheld].sort())) return
    const batch = this.db.batch()
    batch.put(this.prefix + 'withheld', list)
    await batch.flush()
    this.withheld = new Set(list)
    if (this.onchange !== null) this.onchange({ added: 0, removed: 0, fixed: 0, noted: 1 })
  }

  // Спрятана ли запись или заметка с этим именем (withhold)
  _withheld(id) {
    if (this.withheld.size === 0 || typeof id !== 'string') return false
    const at = id.lastIndexOf(':')
    return at > 0 && this.withheld.has(id.slice(0, at))
  }

  // Добавляет базу чата и вносит в ленту всё, что в ней есть. Параметры — у Source
  async add(base, opts) {
    const source = new Source(this, base, opts)
    const { fixed, count, signed } = source.first
      ? this.state
      : (await this.db.get(source.prefix + 'state')) || { fixed: 0, count: 0, signed: 0 }
    source.state = { fixed, count, signed }
    if (count > 0) source.after = [] // ждать прежних было нужно при первом знакомстве
    this.sources.push(source)
    source.listen()
    await this.update()
  }

  close() {
    this.closed = true
    for (const source of this.sources) source.close()
    return this.running || Promise.resolve()
  }

  // Обновления идут строго по очереди. Если во время обновления пришло новое изменение,
  // после него будет ещё один проход
  update() {
    if (this.running !== null) {
      this.again = true
      return this.running
    }
    this.running = this._loop().finally(() => {
      this.running = null
    })
    return this.running
  }

  async _loop() {
    do {
      this.again = false
      for (const source of [...this.sources]) {
        if (this.closed) return
        if (this._ready(source)) await this._sync(source)
      }
    } while (this.again)
  }

  // Пора ли вносить в ленту сообщения этой базы. Устройство, которое получает всю переписку разом, иначе
  // могло бы поставить написанное после смены ключа выше написанного до неё
  _ready(source) {
    if (source.after.length === 0) return true
    const behind = source.after.some(({ key, count }) => {
      const before = this.sources.find((other) => other.key === key)
      return before === undefined || before.state.count < count
    })
    const left = source.until - Date.now()
    if (behind && left > 0) {
      if (source.timer === null) source.timer = setTimeout(source.onupdate, left + 10)
      return false
    }
    clearTimeout(source.timer)
    source.after = []
    return true
  }

  // Больше не ждать прежних баз: человек сам написал в эту, и сообщение должно встать в ленту сразу
  release(base) {
    for (const source of this.sources) if (source.base === base) source.after = []
  }

  async _sync(source) {
    const live = source.base.view.core
    if (live !== source.core) {
      // Первый проход или база пересоздала вид: подписываемся и сверяем хвост целиком
      if (source.core !== null) source.core.off('truncate', source.ontruncate)
      live.on('truncate', source.ontruncate)
      source.core = live
      source.truncated = true
    }

    const state = { ...source.state }
    const total = { next: this.state.next, size: this.state.size, maxTs: this.state.maxTs }
    const fork = live.fork
    const truncated = !source.checked || source.truncated || fork !== source.fork
    source.truncated = false
    // Читаем до снимка: значение может только вырасти, а меньшее безопасно
    const signed = live.signedLength

    // Снимок вида: пока читаем, база может переставить хвост
    const view = source.base.view.snapshot()
    const batch = this.db.batch()
    const changes = { added: 0, removed: 0, fixed: 0, noted: 0 }
    const heard = new Map()
    const unheard = new Map()
    const lost = []

    // Место входа этого устройства в базу (поле since записи об устройстве). Сообщения, стоящие
    // в общем порядке раньше, — история: устройство получило их разом, а не по мере написания.
    // В базе, которая появилась при нём, истории нет: оно входит в неё позже создателя, но в чате уже было
    let since = null
    // То же место у первого из устройств этого человека: с него он в этом чате
    let present = null
    const isHistory = async (entry) => {
      if (source.live) return false
      if (since === null) {
        const mine = await view.get('device/' + source.writer)
        // Устройство ещё не вошло: всё, что оно сейчас видит, написано до его входа
        since = mine === null ? Infinity : mine.value.since || 0
      }
      const place = Number(entry.key.slice(4))
      if (place >= since) return false
      // Подключённое устройство входит в чат не сразу: ему нужна связь с кем-нибудь оттуда. Написанное за это время —
      // новость, если человек в чате уже был. Иначе телефон промолчал бы о первых сообщениях после подключения
      if (this.me === null || entry.value.ts < this.me.since) return true
      if (present === null) present = this.me.whole ? 0 : await presentSince(view, this.me.identity)
      return place < present
    }

    // Дошло ли закреплённое сообщение до людей, то есть ставить ли ему ✓✓. Своё с отозванного устройства — нет:
    // прежняя база его принять могла, если отзыв в ней закрепиться не успел, но остальные его не считают (cut)
    let out = null
    const delivered = async (m) => {
      if (m.writer !== source.writer) return true
      if (out === null) {
        const mine = await view.get('device/' + source.writer)
        out = mine !== null && mine.value.revoked
      }
      return !out
    }

    // Журналы авторов, открытые за этот проход: из них читаются ответы и заметки (core/notes.js)
    const logs = new Map()
    const nodeOf = async (m) => {
      let core = logs.get(m.writer)
      if (core === undefined) {
        core = openLog(source.base, m.writer)
        logs.set(m.writer, core)
      }
      try {
        await core.ready()
        return await nodeAt(core, Number(m.id.slice(m.writer.length + 1)))
      } catch {
        return null
      }
    }
    const noted = new Set()

    const append = async (entry, isFixed) => {
      const m = entry.value
      // Написано отозванным устройством после того, как при его отзыве сменили ключ
      if (this.cuts.has(m.writer) && Number(m.id.slice(m.writer.length + 1)) > this.cuts.get(m.writer)) return
      // Ответ или заметка: что в них, лежит в журнале автора, а не в виде базы.
      // op = null — записи на диске ещё нет, note = null — это обычное сообщение
      const mark = m.event === undefined && notes.marked(m.text)
      const op = mark ? await nodeOf(m) : null
      const note = op === null ? null : notes.read(op)
      const history = await isHistory(entry)
      const at = this.now()
      // Раньше, чем пришло, сообщение написано быть не могло: чужие часы могут спешить
      const ts = Math.min(m.ts, at)
      const pos = total.next++
      const own = this.receipts !== null && m.identity === this.receipts
      if (this.receipts !== null && !own) {
        const number = Number(m.id.slice(m.writer.length + 1))
        heard.set(m.writer, Math.max(number, heard.get(m.writer) || this.heard.get(m.writer) || 0))
      }
      if (!isFixed) batch.put(source.prefix + 't/' + m.id, pos)
      if (note !== null && !isMessage(note)) {
        putNote(batch, this.prefix, pos, { id: m.id, identity: m.identity, ts }, note, source.first ? null : source.key)
        noted.add(note.of)
        changes.noted++
        return
      }
      const record = {
        id: m.id,
        identity: m.identity,
        writer: m.writer,
        text: m.text,
        ts, // когда написано, по часам автора
        at, // когда пришло на это устройство
        // История: написано до входа этого устройства в чат. Показывается по времени написания
        history,
        // Опоздавшее: выше в ленте уже стоит сообщение, написанное заметно позже.
        // К истории это не относится: она вся пришла разом
        late: !history && ts < total.maxTs - this.lateTolerance,
        fixed: isFixed && (await delivered(m))
      }
      if (!source.first) record.base = source.key
      if (m.event !== undefined) record.event = m.event
      if (note !== null) {
        putMessage(batch, this.prefix, pos, record, note)
      } else if (mark && op === null) {
        // Записи из журнала на диске нет: её ждут из сети (pending и resolve)
        record.pending = notes.markOf(m.text)
        batch.put(this.prefix + 'q/' + posKey(pos), true)
      }
      if (own) {
        if (history) {
          record.got = true // своё, полученное от других: значит, оно у кого-то есть
        } else {
          batch.put(this.prefix + 'd/' + m.id, pos)
          unheard.set(m.id, pos)
        }
      }
      if (m.image !== undefined) {
        // Ссылка на картинку. Самой картинки на устройстве может ещё не быть: её надо скачать
        record.image = m.image
        batch.put(this.prefix + 'p/' + posKey(pos), 'wanted')
      }
      batch.put(this.prefix + 'e/' + posKey(pos), record)
      if (ts > total.maxTs) total.maxTs = ts
      total.size++
      changes.added++
    }

    // Читает сообщения общего порядка и считает прочитанное
    const slice = async function* (from, to) {
      for await (const entry of range(view, from, to)) {
        this.reads++
        yield entry
      }
    }.bind(this)

    try {
      await view.ready()
      const counter = await view.get('meta/count')
      const count = counter === null ? 0 : counter.value
      // Сверять ли хвост целиком
      const full = truncated || count < state.count

      // 1. Что закрепилось с прошлого раза. Закреплённые сообщения идут в общем порядке подряд
      const fixedNow = new Set()
      if (full || signed !== state.signed) {
        for await (const entry of slice(state.fixed, count)) {
          if (entry.seq >= signed) break
          const m = entry.value
          const pos = await this.db.get(source.prefix + 't/' + m.id)
          const key = pos === null ? null : this.prefix + 'e/' + posKey(pos)
          const old = key === null ? null : await this.db.get(key)
          if (old === null) {
            // Заметка стоит не среди записей ленты, а отдельно
            const aside = pos === null ? null : await this.db.get(this.prefix + 'a/' + posKey(pos))
            if (aside === null) await append(entry, true) // пришло уже закреплённым
          } else if (await delivered(m)) {
            batch.put(key, { ...old, fixed: true })
            changes.fixed++
          }
          if (pos !== null) batch.del(source.prefix + 't/' + m.id)
          fixedNow.add(m.id)
          state.fixed++
        }
      }

      // 2. Незакреплённый хвост
      if (full) {
        // Сверка: что в ленте числится в хвосте и что в хвосте базы на самом деле
        const known = new Map()
        const tail = { gte: source.prefix + 't/', lt: source.prefix + 't0' }
        for (const { key, value } of await this.db.range(tail)) {
          const id = key.slice(source.prefix.length + 2)
          if (!fixedNow.has(id)) known.set(id, value)
        }
        for await (const entry of slice(state.fixed, count)) {
          if (known.has(entry.value.id)) known.delete(entry.value.id)
          else await append(entry, false)
        }
        // База приняла сообщение, а после перестановки отвергла: из ленты оно пропадает
        for (const [id, pos] of known) {
          batch.del(source.prefix + 't/' + id)
          const note = await this.db.get(this.prefix + 'a/' + posKey(pos))
          if (note !== null) {
            batch.del(this.prefix + 'a/' + posKey(pos))
            batch.del(this.prefix + 'x/' + note.of + '/' + posKey(pos))
            changes.noted++
            continue
          }
          batch.del(this.prefix + 'e/' + posKey(pos))
          batch.del(this.prefix + 'p/' + posKey(pos))
          batch.del(this.prefix + 'f/' + posKey(pos))
          batch.del(this.prefix + 'c/' + posKey(pos))
          batch.del(this.prefix + 'l/' + posKey(pos))
          batch.del(this.prefix + 'q/' + posKey(pos))
          if (this.receipts !== null) batch.del(this.prefix + 'd/' + id)
          lost.push(id)
          total.size--
          changes.removed++
        }
      } else {
        // Перестановки не было: всё прежнее на месте, читаем только новое
        for await (const entry of slice(Math.max(state.count, state.fixed), count)) {
          if ((await this.db.get(source.prefix + 't/' + entry.value.id)) !== null) continue
          await append(entry, false)
        }
      }

      state.count = count
      state.signed = signed
    } catch (err) {
      // Проход не удался: на диск ничего не попало, а сверку хвоста следующий проход повторит
      batch.discard()
      if (truncated) source.truncated = true
      // База переставила хвост, пока читали, и снимок обрезался вместе с ним. Это не сбой: читаем заново,
      // со свежего снимка. Иначе ошибку получил бы тот, кто ждал ленту, например отправка уже записанного сообщения
      if (err.code === 'SNAPSHOT_NOT_AVAILABLE') {
        source.truncated = true
        this.again = true
        return
      }
      throw err
    } finally {
      await view.close().catch(() => {})
      for (const core of logs.values()) await core.close().catch(() => {})
    }

    // Пока читали, вид мог обрезаться: тогда прочитанное могло не сойтись с прежним.
    // Дубликатов это не даёт (каждое сообщение сверяется по имени), но убранные базой
    // сообщения проход мог пропустить — следующий сверит хвост целиком
    if (source.truncated || live.fork !== fork) this.again = true
    // Закреплённая длина выросла, пока читали: событие об этом уже могло пройти
    if (live.signedLength !== signed) this.again = true
    // Этой базы могли ждать другие
    if (state.count !== source.state.count) this.again = this.again || this.sources.some((other) => other.after.length > 0)

    const moved = JSON.stringify(state) !== JSON.stringify(source.state)
    const shared = source.first ? { ...state, ...total } : { ...this.state, ...total }
    if (moved && !source.first) batch.put(source.prefix + 'state', state)
    for (const [writer, number] of heard) batch.put(this.prefix + 'w/' + writer, number)
    if (JSON.stringify(shared) !== JSON.stringify(this.state)) batch.put(this.prefix + 'state', shared)
    try {
      await batch.flush()
    } catch (err) {
      if (truncated) source.truncated = true
      throw err
    }

    this.state = shared
    for (const [writer, number] of heard) this.heard.set(writer, number)
    for (const [id, pos] of unheard) this.unheard.set(id, pos)
    for (const id of lost) this.unheard.delete(id)
    for (const id of noted) this.noted.add(id)
    source.state = state
    source.fork = fork
    source.checked = true

    if (this.onchange !== null && changes.added + changes.removed + changes.fixed + changes.noted > 0) {
      this.onchange(changes)
    }
  }

  // Записи ленты для показа, от старых к новым, такими, какими их видит человек me (личность): с правками
  // и реакциями, без убранных (dress). Без before — последние limit записей, с before — limit записей перед
  // этим местом (для подгрузки вверх)
  async read({ limit = 100, before = null, me = null, skip = null } = {}) {
    return (await this.page({ limit, before, me, skip })).entries
  }

  // То же, и есть ли раньше прочитанного ещё записи для показа: { entries, earlier }.
  // skip — каких записей в этой ленте не видно (в «Сохранённых» — картинок своих коллекций): в счёт они не идут
  async page({ limit = 100, before = null, me = null, skip = null } = {}) {
    const entries = []
    let lt = before === null ? this.prefix + 'e0' : this.prefix + 'e/' + posKey(before)
    let earlier = false
    // Убранные записи не в счёт: читаем дальше, пока не наберётся limit видимых
    while (true) {
      const rows = await this.db.range({ gte: this.prefix + 'e/', lt, reverse: true, limit: Math.max(limit - entries.length, skip === null ? 1 : 50) })
      if (rows.length === 0) break
      lt = rows[rows.length - 1].key
      for (const { key, value } of rows) {
        const entry = await this.dress({ pos: Number(key.slice(this.prefix.length + 2)), ...value }, me)
        if (entry === null || (skip !== null && skip(entry))) continue
        if (entries.length === limit) {
          earlier = true
          break
        }
        entries.push(entry)
      }
      if (earlier) break
    }
    entries.reverse()
    // У сообщения с картинкой — что с ней на этом устройстве: ready, wanted или bad.
    // С файлом или голосовым — так же: ready, idle, auto, asked или bad
    for (const entry of entries) {
      if (entry.image !== undefined) entry.picture = (await this.db.get(this.prefix + 'p/' + posKey(entry.pos))) || 'ready'
      if (entry.file !== undefined || entry.voice !== undefined) entry.transfer = (await this.db.get(this.prefix + 'f/' + posKey(entry.pos))) || 'ready'
    }
    return { entries, earlier }
  }

  // Все записи после места after, какими их видит человек me, по порядку; убранные пропущены.
  // Места считаются с нуля: after = -1 — с самого начала.
  // Для поиска (core/search.js): читает ленту кусками, не держа её всю в одном запросе к базе
  async visible({ after = -1, me = null } = {}) {
    const out = []
    let gte = this.prefix + 'e/' + posKey(after + 1)
    while (true) {
      const rows = await this.db.range({ gte, lt: this.prefix + 'e0', limit: 500 })
      for (const { key, value } of rows) {
        const entry = await this.dress({ pos: Number(key.slice(this.prefix.length + 2)), ...value }, me)
        if (entry !== null) out.push(entry)
      }
      if (rows.length < 500) return out
      gte = this.prefix + 'e/' + posKey(Number(rows[rows.length - 1].key.slice(this.prefix.length + 2)) + 1)
    }
  }

  // Ключи журналов, в которых лежат картинки, файлы и голосовые этой ленты, вместе с убранными
  async cores() {
    const out = new Set()
    for (let gte = this.prefix + 'e/'; ; ) {
      const rows = await this.db.range({ gte, lt: this.prefix + 'e0', limit: 500 })
      for (const { value } of rows) for (const ref of [value.image, value.file, value.voice]) if (ref) out.add(ref.core)
      if (rows.length < 500) return out
      gte = rows[rows.length - 1].key + '0'
    }
  }

  // Запись ленты такой, какой её видит человек me (core/notes.js, apply); null — ему её не показывают:
  // она убрана, или это заметка, которую ещё ждут из сети
  async dress(entry, me) {
    if (this._withheld(entry.id)) return null
    if (entry.event !== undefined) return entry
    if (this.hidden.has(entry.id)) return null
    if (entry.pending === 'note') return null
    if (!this.noted.has(entry.id)) return entry
    const rows = await this.db.range({ gte: this.prefix + 'x/' + entry.id + '/', lt: this.prefix + 'x/' + entry.id + '0' })
    const list = rows.map(({ key, value }) => ({ pos: Number(key.slice(key.lastIndexOf('/') + 1)), ...value })).filter((note) => !this._withheld(note.id))
    return notes.apply(entry, list, me)
  }

  // Место видимого сообщения с этим именем; null — его нет или человек me его не видит
  async locate(id, me) {
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'e/', lt: this.prefix + 'e0', reverse: true })) {
      if (value.id !== id) continue
      const pos = Number(key.slice(this.prefix.length + 2))
      return (await this.dress({ pos, ...value }, me)) === null ? null : pos
    }
    return null
  }

  // Писал ли этот человек что-нибудь после этого времени: сообщение или событие группы. Пришло раньше — значит,
  // и написано раньше, поэтому дальше таких записей не читаем
  async wrote(identity, since) {
    for (let lt = this.prefix + 'e0'; ; ) {
      const rows = await this.db.range({ gte: this.prefix + 'e/', lt, reverse: true, limit: 200 })
      for (const { value } of rows) {
        if (value.at < since) return false
        if (value.identity === identity && value.ts >= since && !this._withheld(value.id)) return true
      }
      if (rows.length < 200) return false
      lt = rows[rows.length - 1].key
    }
  }

  // Убирает сообщение только у себя, на этом устройстве. На другие устройства это не передаётся
  async hide(id) {
    if (this.hidden.has(id)) return
    const batch = this.db.batch()
    batch.put(this.prefix + 'h/' + id, true)
    await batch.flush()
    this.hidden.add(id)
    if (this.onchange !== null) this.onchange({ added: 0, removed: 0, fixed: 0, noted: 1 })
  }

  // Сообщения с меткой заметки, записи которых из журнала автора на диске ещё нет:
  // [{ pos, writer, number, base }]; base — ключ базы, null — первая
  async pending() {
    const out = []
    for (const { key } of await this.db.range({ gte: this.prefix + 'q/', lt: this.prefix + 'q0' })) {
      const entry = await this.entry(Number(key.slice(this.prefix.length + 2)))
      if (entry === null || entry.pending === undefined) continue
      out.push({ pos: entry.pos, writer: entry.writer, number: Number(entry.id.slice(entry.writer.length + 1)), base: entry.base || null })
    }
    return out
  }

  // Запись из журнала автора для сообщения на месте pos пришла (op). Ответ становится ответом, заметка уходит
  // из ленты и меняет то сообщение, о котором написана, а остальное остаётся обычным сообщением.
  // Возвращает, изменилась ли лента
  resolve(pos, op) {
    return this._alone(() => this._resolve(pos, op), false)
  }

  async _resolve(pos, op) {
    const key = this.prefix + 'e/' + posKey(pos)
    const entry = await this.db.get(key)
    const batch = this.db.batch()
    batch.del(this.prefix + 'q/' + posKey(pos))
    if (entry === null || entry.pending === undefined) {
      await batch.flush()
      return false
    }
    const note = notes.read(op)
    const { pending, ...rest } = entry
    let of = null
    if (note === null) {
      batch.put(key, rest)
    } else if (isMessage(note)) {
      putMessage(batch, this.prefix, pos, rest, note)
      batch.put(key, rest)
    } else {
      // Заметка: из записей ленты она уходит, место за ней остаётся
      batch.del(key)
      batch.del(this.prefix + 'p/' + posKey(pos))
      batch.del(this.prefix + 'c/' + posKey(pos))
      putNote(batch, this.prefix, pos, entry, note, entry.base || null)
      of = note.of
      this.state = { ...this.state, size: this.state.size - 1 }
      batch.put(this.prefix + 'state', this.state)
    }
    await batch.flush()
    if (of !== null) this.noted.add(of)
    return true
  }

  // Карточки одного вида (core/cards.js), какими их видит человек me, по порядку ленты; убранных нет
  async cards(kind, me) {
    const out = []
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'c/', lt: this.prefix + 'c0' })) {
      if (value !== kind) continue
      const entry = await this.entry(Number(key.slice(this.prefix.length + 2)))
      const seen = entry === null || entry.card === undefined ? null : await this.dress(entry, me)
      if (seen !== null) out.push(seen)
    }
    return out
  }

  // Перечитывает то, что приняла сборка до 0.21.0: карточки и сохранённое для неё обычный текст, а в правках
  // карточек она запомнила только текст. Записи берутся из журналов авторов. Нужно чату «Сохранённые»
  // (core/saved.js), и только после обновления Kot. Возвращает, сколько записей изменилось
  async recheck() {
    const found = await this._alone(() => this._recheck(), 0)
    if (found > 0 && this.onchange !== null) this.onchange({ added: 0, removed: 0, fixed: 0, noted: found })
    return found
  }

  async _recheck() {
    const logs = new Map()
    const nodeOf = async (id, base) => {
      const source = this.sources.find((one) => (base === undefined ? one.first : one.key === base))
      if (source === undefined) return null
      const writer = id.slice(0, id.indexOf(':'))
      if (!logs.has(writer)) logs.set(writer, openLog(source.base, writer))
      try {
        await logs.get(writer).ready()
        return await nodeAt(logs.get(writer), Number(id.slice(writer.length + 1)))
      } catch {
        return null
      }
    }
    const batch = this.db.batch()
    let found = 0
    try {
      const known = new Set()
      for (const { key, value } of await this.db.range({ gte: this.prefix + 'e/', lt: this.prefix + 'e0' })) {
        if (value.card !== undefined) known.add(value.id)
        if (value.event !== undefined || value.pending !== undefined || value.card !== undefined || value.from !== undefined) continue
        const pos = Number(key.slice(this.prefix.length + 2))
        const plain = value.file === undefined && value.voice === undefined
        if (plain && !notes.carded(value.text)) continue
        const op = await nodeOf(value.id, value.base)
        if (op === null) continue
        const note = notes.read(op)
        if (note === null || !isMessage(note) || (note.card === undefined && note.from === undefined)) continue
        const record = { ...value, text: note.body }
        if (note.from !== undefined) record.from = note.from
        if (note.card !== undefined) {
          record.card = note.card
          batch.put(this.prefix + 'c/' + posKey(pos), note.card.kind)
          known.add(value.id)
        }
        batch.put(key, record)
        found++
      }
      for (const id of known) {
        for (const { key, value } of await this.db.range({ gte: this.prefix + 'x/' + id + '/', lt: this.prefix + 'x/' + id + '0' })) {
          if (value.kind !== 'edit' || value.card !== undefined) continue
          const op = await nodeOf(value.id, value.base)
          const note = op === null ? null : notes.read(op)
          if (note === null || note.card === undefined) continue
          batch.put(key, { ...value, card: note.card })
          found++
        }
      }
    } catch (err) {
      batch.discard()
      throw err
    } finally {
      for (const core of logs.values()) await core.close().catch(() => {})
    }
    if (found > 0) await batch.flush()
    else batch.discard()
    return found
  }

  // Картинка превью ссылки у сообщения на месте pos: JPEG строкой base64; null — её нет
  previewImage(pos) {
    return this.db.get(this.prefix + 'l/' + posKey(pos))
  }

  // Одна запись ленты по её месту; null, если такой нет
  async entry(pos) {
    if (!Number.isSafeInteger(pos) || pos < 0) return null
    const value = await this.db.get(this.prefix + 'e/' + posKey(pos))
    return value === null ? null : { pos, ...value }
  }

  // Сообщения, картинки которых ещё не скачаны: [{ pos, image, base }]; base — ключ базы, null — первая
  async wanted() {
    const out = []
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'p/', lt: this.prefix + 'p0' })) {
      if (value !== 'wanted') continue
      const entry = await this.entry(Number(key.slice(this.prefix.length + 2)))
      if (entry !== null && entry.image !== undefined && !this._withheld(entry.id)) out.push({ pos: entry.pos, image: entry.image, base: entry.base || null })
    }
    return out
  }

  // Сообщения с файлом или голосовым, которых на диске ещё нет: [{ pos, file, voice, state, base }].
  // state — 'idle', 'auto', 'asked' или 'bad' (f/); base — ключ базы, null — первая
  async attachments() {
    const out = []
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'f/', lt: this.prefix + 'f0' })) {
      const entry = await this.entry(Number(key.slice(this.prefix.length + 2)))
      if (entry === null || (entry.file === undefined && entry.voice === undefined) || this._withheld(entry.id)) continue
      out.push({ pos: entry.pos, file: entry.file, voice: entry.voice, state: value, base: entry.base || null })
    }
    return out
  }

  // Что теперь с файлом или голосовым: 'ready' — на диске, остальное — как в attachments
  async settleFile(pos, state) {
    const batch = this.db.batch()
    if (state === 'ready') batch.del(this.prefix + 'f/' + posKey(pos))
    else batch.put(this.prefix + 'f/' + posKey(pos), state)
    await batch.flush()
  }

  // Что с файлом сообщения на месте pos: 'ready' или одно из состояний attachments
  async fileState(pos) {
    return (await this.db.get(this.prefix + 'f/' + posKey(pos))) || 'ready'
  }

  // Чем кончилась загрузка картинки: 'ready' — она на диске, 'bad' — негодна
  async settle(pos, state) {
    const batch = this.db.batch()
    if (state === 'ready') batch.del(this.prefix + 'p/' + posKey(pos))
    else batch.put(this.prefix + 'p/' + posKey(pos), state)
    await batch.flush()
  }

  // Чужие сообщения, которых человек ещё не видел: { count, calls, call }. count — сколько их, не больше limit;
  // calls — места тех, что его зовут (core/mentions.js), от раннего к позднему, call — последнее из них или null.
  //   identity  личность владельца устройства. Его собственное сообщение, с какого бы устройства оно
  //             ни пришло, значит, что всё стоящее выше он уже видел
  //   history   считать ли историю — написанное до входа этого устройства в чат. У чата, полученного
  //             от другого своего устройства, история не считается: человек читал её там
  async unread(identity, { history = true, limit = UNREAD_LIMIT } = {}) {
    const mark = (await this.db.get(this.prefix + 'read')) || 0
    const rows = await this.db.range({
      gte: this.prefix + 'e/' + posKey(mark),
      lt: this.prefix + 'e0',
      reverse: true,
      limit
    })
    const out = { count: 0, last: null, calls: [], call: null }
    for (const { key, value } of rows) {
      if (value.identity === identity) break
      if (value.event !== undefined) continue // событие группы — не сообщение
      const entry = await this.dress({ pos: Number(key.slice(this.prefix.length + 2)), ...value }, identity)
      if (entry === null || (!history && value.history)) continue
      out.count++
      if (out.last === null) out.last = entry
      if (callOf(entry, identity) === null) continue
      out.calls.unshift(entry.pos)
      if (out.call === null) out.call = entry
    }
    return out
  }

  // Человек видел ленту до места pos включительно. Назад отметка не двигается.
  // Возвращает, изменилась ли она.
  //   reader  личность читателя, если о прочтении нужно будет сказать авторам (core/reads.js); null — не нужно
  async markRead(pos, { reader = null } = {}) {
    if (!Number.isSafeInteger(pos) || pos < 0 || this.state === null) return false
    if (pos < ((await this.db.get(this.prefix + 'read')) || 0)) return false
    return this._alone(() => this._markRead(pos, reader), false)
  }

  async _markRead(pos, reader) {
    const next = Math.min(pos + 1, this.state.next)
    const mark = (await this.db.get(this.prefix + 'read')) || 0
    if (next <= mark) return false
    const watched = reader === null ? new Map() : await this._watch(mark, next, reader)
    const batch = this.db.batch()
    batch.put(this.prefix + 'read', next)
    for (const [writer, value] of watched) batch.put(this.prefix + 'y/' + writer, value)
    await batch.flush()
    for (const [writer, value] of watched) this.watched.set(writer, value)
    return true
  }

  // Что станет с отметками о чужих журналах, когда человек увидел места ленты с from до to (не включая)
  async _watch(from, to, reader) {
    const now = this.now()
    const seen = new Map() // журнал и история ли это -> шаг
    for (let gte = this.prefix + 'e/' + posKey(from); ; ) {
      const rows = await this.db.range({ gte, lt: this.prefix + 'e/' + posKey(to), limit: 500 })
      for (const { value } of rows) {
        if (value.identity === reader || value.event !== undefined) continue
        const number = Number(value.id.slice(value.writer.length + 1))
        const key = value.writer + (value.history === true ? '/h' : '')
        const step = seen.get(key) || { writer: value.writer, identity: value.identity, from: number, to: number, ts: value.history === true ? 0 : now }
        seen.set(key, { ...step, from: Math.min(step.from, number), to: Math.max(step.to, number) })
      }
      if (rows.length < 500) break
      gte = this.prefix + 'e/' + posKey(Number(rows[rows.length - 1].key.slice(this.prefix.length + 2)) + 1)
    }
    const out = new Map()
    for (const { writer, identity, from, to, ts } of seen.values()) {
      const old = out.get(writer) || this.watched.get(writer) || { steps: [] }
      out.set(writer, { identity, steps: reads.join(old.steps, [[from, to, ts]]) })
    }
    return out
  }

  // Что сказать этому человеку о прочтении написанного им (telling в core/reads.js)
  watchedOf(identity) {
    return reads.telling([...this.watched].filter(([, value]) => value.identity === identity).map(([writer, value]) => [writer, value.steps]))
  }

  // Человек identity сказал, что прочитал в наших журналах. own — (журнал) => наш ли он.
  // Возвращает, узнали ли мы что-то новое
  async readBy(identity, marks, own) {
    const news = () =>
      reads
        .clean(marks, this.now())
        .filter(([writer]) => own(writer))
        .map(([writer, steps]) => {
          const old = (this.readers.get(writer) || new Map()).get(identity) || []
          return [writer, reads.join(old, steps), old]
        })
        .filter(([, steps, old]) => JSON.stringify(steps) !== JSON.stringify(old))
    if (news().length === 0) return false
    return this._alone(async () => {
      const list = news()
      const batch = this.db.batch()
      for (const [writer, steps] of list) batch.put(this.prefix + 'z/' + writer + '/' + identity, steps)
      await batch.flush()
      for (const [writer, steps] of list) this._readersOf(writer).set(identity, steps)
      return list.length > 0
    }, false)
  }

  // Кто прочитал своё сообщение entry: [{ identity, at }]; at = null — время неизвестно
  readersOf(entry) {
    const number = Number(entry.id.slice(entry.writer.length + 1))
    const out = []
    for (const [identity, steps] of this.readers.get(entry.writer) || []) {
      const at = reads.when(steps, number)
      if (at !== undefined) out.push({ identity, at })
    }
    return out
  }

  // Принимает в себя другую ленту: оказалось, что это один и тот же чат (unite в core/messenger.js). Её записи
  // встают ниже своих с прежними отметками, а на диске её больше нет. Другую ленту сначала закрывают.
  //   key    ключ первой базы другой ленты
  //   skip   базы, которые есть и здесь: их сообщения в этой ленте уже стоят
  //   extra  (batch) => что записать той же пачкой
  async absorb(other, key, skip, extra) {
    while (this.running !== null) await this.running.catch(() => {})
    this.running = this._absorb(other, key, skip, extra).finally(() => {
      this.running = null
    })
    await this.running
  }

  async _absorb(other, first, skip, extra) {
    const batch = this.db.batch()
    const shift = this.state.next
    const at = this.prefix
    const total = { next: shift + other.state.next, size: this.state.size, maxTs: Math.max(this.state.maxTs, other.state.maxTs) }
    const end = other.prefix.slice(0, -1) + '0' // знак «0» идёт сразу после «/»
    const noted = []
    const hidden = []
    const watched = new Map()
    const readers = []
    for (const { key, value } of await this.db.range({ gte: other.prefix, lt: end })) {
      batch.del(key)
      const [kind, ...rest] = key.slice(other.prefix.length).split('/')
      const pos = () => posKey(Number(rest[0]) + shift)
      if (kind === 'e' && !skip.has(value.base || first)) {
        batch.put(at + 'e/' + pos(), { ...value, base: value.base || first })
        total.size++
      } else if (kind === 'p' || kind === 'q' || kind === 'f') {
        const entry = await other.entry(Number(rest[0]))
        if (entry !== null && !skip.has(entry.base || first)) batch.put(at + kind + '/' + pos(), value)
      } else if (kind === 'a' && !skip.has(value.base || first)) {
        batch.put(at + 'a/' + pos(), { ...value, base: value.base || first })
      } else if (kind === 'x' && !skip.has(value.base || first)) {
        batch.put(at + 'x/' + rest[0] + '/' + posKey(Number(rest[1]) + shift), { ...value, base: value.base || first })
        noted.push(rest[0])
      } else if (kind === 'h') {
        batch.put(at + 'h/' + rest[0], value)
        hidden.push(rest[0])
      } else if (kind === 'y') {
        const own = this.watched.get(rest[0])
        watched.set(rest[0], own === undefined ? value : { ...own, steps: reads.join(own.steps, value.steps) })
        batch.put(at + 'y/' + rest[0], watched.get(rest[0]))
      } else if (kind === 'z') {
        const own = (this.readers.get(rest[0]) || new Map()).get(rest[1]) || []
        const steps = reads.join(own, value)
        readers.push([rest[0], rest[1], steps])
        batch.put(at + 'z/' + rest.join('/'), steps)
      } else if (kind === 't' && !skip.has(first)) {
        batch.put(at + 'b/' + first + '/t/' + rest.join('/'), value + shift)
      } else if (kind === 'b' && !skip.has(rest[0])) {
        batch.put(at + 'b/' + rest.join('/'), rest[1] === 't' ? value + shift : value)
      }
    }
    if (!skip.has(first)) {
      const { fixed, count, signed } = other.state
      batch.put(at + 'b/' + first + '/state', { fixed, count, signed })
    }
    // Если здесь всё прочитано, остаётся то, чего человек не видел там
    const mark = (await this.db.get(at + 'read')) || 0
    if (mark >= shift) batch.put(at + 'read', shift + ((await this.db.get(other.prefix + 'read')) || 0))
    const state = { ...this.state, ...total }
    batch.put(at + 'state', state)
    extra(batch)
    await batch.flush()
    this.state = state
    for (const id of noted) this.noted.add(id)
    for (const id of hidden) this.hidden.add(id)
    for (const [writer, value] of watched) this.watched.set(writer, value)
    for (const [writer, identity, steps] of readers) this._readersOf(writer).set(identity, steps)
  }

  get size() {
    return this.state === null ? 0 : this.state.size
  }
}

module.exports = { Feed, LATE_TOLERANCE, UNREAD_LIMIT }
