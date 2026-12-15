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
//   cuts           [[журнал, число]]: сколько записей отозванных устройств считается (cut)
//   read           первое место ленты, которое человек на этом устройстве ещё не видел
// Только в группе, где «дошло» считается не по закреплению, а по ответам других устройств (receipts):
//   d/<имя>        место своего сообщения, которого ещё никто не подтвердил
//   w/<журнал>     до какой записи чужого журнала лента дошла: это и есть ответ его хозяину
const { msgKey, hex } = require('./chat')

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

class Feed {
  // db: хранилище устройства. id: имя чата в хранилище. Базы чата добавляет add.
  // onchange({ added, removed, fixed }) вызывается после каждого изменения ленты.
  // receipts — своя личность, если о доставке судят по ответам других устройств (got); null — по закреплению
  constructor(db, id, { onchange = null, now = Date.now, lateTolerance = LATE_TOLERANCE, receipts = null } = {}) {
    this.db = db
    this.prefix = 'feed/' + id + '/'
    this.onchange = onchange
    this.now = now
    this.lateTolerance = lateTolerance
    this.receipts = receipts
    this.heard = new Map() // чужой журнал -> до какой его записи дошла лента
    this.unheard = new Map() // своё сообщение, которого ещё никто не подтвердил -> его место

    this.state = null
    this.sources = []
    this.cuts = new Map() // журнал отозванного устройства -> сколько его записей считается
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
    if (this.receipts === null) return
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'w/', lt: this.prefix + 'w0' })) {
      this.heard.set(key.slice(this.prefix.length + 2), value)
    }
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'd/', lt: this.prefix + 'd0' })) {
      this.unheard.set(key.slice(this.prefix.length + 2), value)
    }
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
    // Записи ленты правит и обновление, поэтому вместе они не идут
    if (this._confirmed(logs).length === 0) return 0
    while (this.running !== null) await this.running.catch(() => {})
    if (this.closed) return 0
    const run = this._got(logs)
    this.running = run
      .catch(() => {})
      .finally(() => {
        this.running = null
        if (this.again && !this.closed) this.update().catch(() => {})
      })
    return run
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
    const changes = { added: 0, removed: 0, fixed: 0 }
    const heard = new Map()
    const unheard = new Map()
    const lost = []

    // Место входа этого устройства в базу (поле since записи об устройстве). Сообщения, стоящие
    // в общем порядке раньше, — история: устройство получило их разом, а не по мере написания.
    // В базе, которая появилась при нём, истории нет: оно входит в неё позже создателя, но в чате уже было
    let since = null
    const isHistory = async (entry) => {
      if (source.live) return false
      if (since === null) {
        const mine = await view.get('device/' + source.writer)
        // Устройство ещё не вошло: всё, что оно сейчас видит, написано до его входа
        since = mine === null ? Infinity : mine.value.since || 0
      }
      return Number(entry.key.slice(4)) < since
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

    const append = async (entry, isFixed) => {
      const m = entry.value
      // Написано отозванным устройством после того, как при его отзыве сменили ключ
      if (this.cuts.has(m.writer) && Number(m.id.slice(m.writer.length + 1)) > this.cuts.get(m.writer)) return
      const history = await isHistory(entry)
      const at = this.now()
      // Раньше, чем пришло, сообщение написано быть не могло: чужие часы могут спешить
      const ts = Math.min(m.ts, at)
      const pos = total.next++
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
      if (this.receipts !== null) {
        const number = Number(m.id.slice(m.writer.length + 1))
        if (m.identity !== this.receipts) {
          heard.set(m.writer, Math.max(number, heard.get(m.writer) || this.heard.get(m.writer) || 0))
        } else if (history) {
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
      if (!isFixed) batch.put(source.prefix + 't/' + m.id, pos)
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
            await append(entry, true) // пришло уже закреплённым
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
          batch.del(this.prefix + 'e/' + posKey(pos))
          batch.del(source.prefix + 't/' + id)
          batch.del(this.prefix + 'p/' + posKey(pos))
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
    source.state = state
    source.fork = fork
    source.checked = true

    if (this.onchange !== null && changes.added + changes.removed + changes.fixed > 0) {
      this.onchange(changes)
    }
  }

  // Записи ленты для показа, от старых к новым. Без before — последние limit записей,
  // с before — limit записей перед этим местом (для подгрузки вверх)
  async read({ limit = 100, before = null } = {}) {
    const rows = await this.db.range({
      gte: this.prefix + 'e/',
      lt: before === null ? this.prefix + 'e0' : this.prefix + 'e/' + posKey(before),
      reverse: true,
      limit
    })
    const entries = rows.reverse().map(({ key, value }) => ({
      pos: Number(key.slice(this.prefix.length + 2)),
      ...value
    }))
    // У сообщения с картинкой — что с ней на этом устройстве: ready, wanted или bad
    for (const entry of entries) {
      if (entry.image !== undefined) entry.picture = (await this.db.get(this.prefix + 'p/' + posKey(entry.pos))) || 'ready'
    }
    return entries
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
      if (entry !== null && entry.image !== undefined) out.push({ pos: entry.pos, image: entry.image, base: entry.base || null })
    }
    return out
  }

  // Чем кончилась загрузка картинки: 'ready' — она на диске, 'bad' — негодна
  async settle(pos, state) {
    const batch = this.db.batch()
    if (state === 'ready') batch.del(this.prefix + 'p/' + posKey(pos))
    else batch.put(this.prefix + 'p/' + posKey(pos), state)
    await batch.flush()
  }

  // Сколько в ленте чужих сообщений, которых человек ещё не видел; не больше limit.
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
    let count = 0
    for (const { value } of rows) {
      if (value.identity === identity) break
      if (value.event !== undefined) continue // событие группы — не сообщение
      if (history || !value.history) count++
    }
    return count
  }

  // Человек видел ленту до места pos включительно. Назад отметка не двигается.
  // Возвращает, изменилась ли она
  async markRead(pos) {
    if (!Number.isSafeInteger(pos) || pos < 0 || this.state === null) return false
    const next = Math.min(pos + 1, this.state.next)
    const mark = (await this.db.get(this.prefix + 'read')) || 0
    if (next <= mark) return false
    const batch = this.db.batch()
    batch.put(this.prefix + 'read', next)
    await batch.flush()
    return true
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
    for (const { key, value } of await this.db.range({ gte: other.prefix, lt: end })) {
      batch.del(key)
      const [kind, ...rest] = key.slice(other.prefix.length).split('/')
      const pos = () => posKey(Number(rest[0]) + shift)
      if (kind === 'e' && !skip.has(value.base || first)) {
        batch.put(at + 'e/' + pos(), { ...value, base: value.base || first })
        total.size++
      } else if (kind === 'p') {
        const entry = await other.entry(Number(rest[0]))
        if (entry !== null && !skip.has(entry.base || first)) batch.put(at + 'p/' + pos(), value)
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
  }

  get size() {
    return this.state === null ? 0 : this.state.size
  }
}

module.exports = { Feed, LATE_TOLERANCE, UNREAD_LIMIT }
