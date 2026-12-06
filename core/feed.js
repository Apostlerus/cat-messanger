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
// Записи в хранилище устройства (prefix = feed/<чат>/):
//   state          { fixed, count, signed, next, size, maxTs }
//   e/<место>      запись ленты: сообщение, когда оно пришло, история ли это
//   t/<имя>        место в ленте для сообщения из незакреплённого хвоста
//   p/<место>      что с картинкой сообщения: 'wanted' — ещё не скачана, 'bad' — скачана, но негодна.
//                  Записи нет — картинка лежит на диске. Сами картинки хранит core/pictures.js
//   read           первое место ленты, которое человек на этом устройстве ещё не видел
const { msgKey, hex } = require('./chat')

// На столько часы собеседников могут расходиться, чтобы сообщение не считалось опоздавшим
const LATE_TOLERANCE = 60 * 1000

// Дальше этого непрочитанные не считаются: окну хватает «очень много»
const UNREAD_LIMIT = 1000

const posKey = (pos) => String(pos).padStart(10, '0')

// Сообщения общего порядка с номерами от from (включая) до to (не включая)
const range = (view, from, to) => view.createReadStream({ gte: msgKey(from), lt: msgKey(to) })

class Feed {
  // base: чат (Autobase). db: хранилище устройства. id: имя чата в хранилище.
  // onchange({ added, removed, fixed }) вызывается после каждого изменения ленты
  constructor(base, db, id, { onchange = null, now = Date.now, lateTolerance = LATE_TOLERANCE } = {}) {
    this.base = base
    this.db = db
    this.writer = hex(base.local.key) // журнал этого устройства в чате
    this.prefix = 'feed/' + id + '/'
    this.onchange = onchange
    this.now = now
    this.lateTolerance = lateTolerance

    this.state = null
    this.core = null // журнал вида, на события которого подписаны
    this.checked = false // хвост сверен с базой после открытия
    this.truncated = false // вид обрезался с прошлого обновления
    this.fork = -1
    this.running = null
    this.again = false
    this.closed = false
    this.reads = 0 // сколько сообщений прочитано из базы за всё время; по нему проверки видят цену обновления

    this._onupdate = () => this.update().catch(() => {})
    this._ontruncate = () => {
      this.truncated = true
    }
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
    this.base.on('update', this._onupdate)
    // После быстрой перемотки вид приходит готовым состоянием, а не событиями обрезки
    this.base.on('fast-forward', this._ontruncate)
    await this.update()
  }

  close() {
    this.closed = true
    this.base.off('update', this._onupdate)
    this.base.off('fast-forward', this._ontruncate)
    if (this.core !== null) this.core.off('truncate', this._ontruncate)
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
      if (this.closed) return
      await this._sync()
    } while (this.again)
  }

  async _sync() {
    const live = this.base.view.core
    if (live !== this.core) {
      // Первый проход или база пересоздала вид: подписываемся и сверяем хвост целиком
      if (this.core !== null) this.core.off('truncate', this._ontruncate)
      live.on('truncate', this._ontruncate)
      this.core = live
      this.truncated = true
    }

    const state = { ...this.state }
    const fork = live.fork
    const truncated = !this.checked || this.truncated || fork !== this.fork
    this.truncated = false
    // Читаем до снимка: значение может только вырасти, а меньшее безопасно
    const signed = live.signedLength

    // Снимок вида: пока читаем, база может переставить хвост
    const view = this.base.view.snapshot()
    const batch = this.db.batch()
    const changes = { added: 0, removed: 0, fixed: 0 }

    // Место входа этого устройства в чат (поле since записи об устройстве). Сообщения, стоящие
    // в общем порядке раньше, — история: устройство получило их разом, а не по мере написания
    let since = null
    const isHistory = async (entry) => {
      if (since === null) {
        const mine = await view.get('device/' + this.writer)
        // Устройство ещё не вошло: всё, что оно сейчас видит, написано до его входа
        since = mine === null ? Infinity : mine.value.since || 0
      }
      return Number(entry.key.slice(4)) < since
    }

    const append = async (entry, isFixed) => {
      const m = entry.value
      const history = await isHistory(entry)
      const at = this.now()
      // Раньше, чем пришло, сообщение написано быть не могло: чужие часы могут спешить
      const ts = Math.min(m.ts, at)
      const pos = state.next++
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
        late: !history && ts < state.maxTs - this.lateTolerance,
        fixed: isFixed
      }
      if (m.image !== undefined) {
        // Ссылка на картинку. Самой картинки на устройстве может ещё не быть: её надо скачать
        record.image = m.image
        batch.put(this.prefix + 'p/' + posKey(pos), 'wanted')
      }
      batch.put(this.prefix + 'e/' + posKey(pos), record)
      if (!isFixed) batch.put(this.prefix + 't/' + m.id, pos)
      if (ts > state.maxTs) state.maxTs = ts
      state.size++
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
      const total = counter === null ? 0 : counter.value
      // Сверять ли хвост целиком
      const full = truncated || total < state.count

      // 1. Что закрепилось с прошлого раза. Закреплённые сообщения идут в общем порядке подряд
      const fixedNow = new Set()
      if (full || signed !== state.signed) {
        for await (const entry of slice(state.fixed, total)) {
          if (entry.seq >= signed) break
          const m = entry.value
          const pos = await this.db.get(this.prefix + 't/' + m.id)
          const key = pos === null ? null : this.prefix + 'e/' + posKey(pos)
          const old = key === null ? null : await this.db.get(key)
          if (old === null) {
            await append(entry, true) // пришло уже закреплённым
          } else {
            batch.put(key, { ...old, fixed: true })
            changes.fixed++
          }
          if (pos !== null) batch.del(this.prefix + 't/' + m.id)
          fixedNow.add(m.id)
          state.fixed++
        }
      }

      // 2. Незакреплённый хвост
      if (full) {
        // Сверка: что в ленте числится в хвосте и что в хвосте базы на самом деле
        const known = new Map()
        const tail = { gte: this.prefix + 't/', lt: this.prefix + 't0' }
        for (const { key, value } of await this.db.range(tail)) {
          const id = key.slice(this.prefix.length + 2)
          if (!fixedNow.has(id)) known.set(id, value)
        }
        for await (const entry of slice(state.fixed, total)) {
          if (known.has(entry.value.id)) known.delete(entry.value.id)
          else await append(entry, false)
        }
        // База приняла сообщение, а после перестановки отвергла: из ленты оно пропадает
        for (const [id, pos] of known) {
          batch.del(this.prefix + 'e/' + posKey(pos))
          batch.del(this.prefix + 't/' + id)
          batch.del(this.prefix + 'p/' + posKey(pos))
          state.size--
          changes.removed++
        }
      } else {
        // Перестановки не было: всё прежнее на месте, читаем только новое
        for await (const entry of slice(Math.max(state.count, state.fixed), total)) {
          if ((await this.db.get(this.prefix + 't/' + entry.value.id)) !== null) continue
          await append(entry, false)
        }
      }

      state.count = total
      state.signed = signed
    } catch (err) {
      // Проход не удался: на диск ничего не попало, а сверку хвоста следующий проход повторит
      batch.discard()
      if (truncated) this.truncated = true
      throw err
    } finally {
      await view.close().catch(() => {})
    }

    // Пока читали, вид мог обрезаться: тогда прочитанное могло не сойтись с прежним.
    // Дубликатов это не даёт (каждое сообщение сверяется по имени), но убранные базой
    // сообщения проход мог пропустить — следующий сверит хвост целиком
    if (this.truncated || live.fork !== fork) this.again = true
    // Закреплённая длина выросла, пока читали: событие об этом уже могло пройти
    if (live.signedLength !== signed) this.again = true

    if (JSON.stringify(state) !== JSON.stringify(this.state)) batch.put(this.prefix + 'state', state)
    try {
      await batch.flush()
    } catch (err) {
      if (truncated) this.truncated = true
      throw err
    }

    this.state = state
    this.fork = fork
    this.checked = true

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

  // Сообщения, картинки которых ещё не скачаны: [{ pos, image }]
  async wanted() {
    const out = []
    for (const { key, value } of await this.db.range({ gte: this.prefix + 'p/', lt: this.prefix + 'p0' })) {
      if (value !== 'wanted') continue
      const entry = await this.entry(Number(key.slice(this.prefix.length + 2)))
      if (entry !== null && entry.image !== undefined) out.push({ pos: entry.pos, image: entry.image })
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

  get size() {
    return this.state === null ? 0 : this.state.size
  }
}

module.exports = { Feed, LATE_TOLERANCE, UNREAD_LIMIT }
