// Отметки о чатах, одинаковые на всех своих устройствах: какие закреплены (core/pins.js) и о чём уведомлять
// (core/levels.js). У каждого вида свои значения, а хранение и обмен общие, они здесь.
//
// Почему не в личной базе. Правило базы (apply) должно быть одинаковым у всех сборок, иначе вид базы у них
// разойдётся (docs/decisions.md), а новой записи прежние сборки не знают. Поэтому отметки, как и профиль
// (core/profiles.js), лежат на диске устройства и ходят к своим устройствам по каналу kot/devices (core/handover.js):
//   { type: <вид>, <вид>: { <ключ чата>: { …, ts } } }   все отметки разом. Прежние сборки такого не замечают
// Слушаем только своё устройство, которому верим (trustsLink в core/keyring.js).
//
// Ключ чата одинаков на всех своих устройствах, хотя id чата у каждого свой:
//   g<имя группы>        у группы — её имя для компьютеров (gid), одно у всех участников
//   p<личность>          у чата на двоих — собеседник: чат с одним человеком всегда один (unite в core/messenger.js)
// Отметку меняют с разных устройств и не всегда на связи, поэтому из двух верна более поздняя, а при равном
// времени решает сам вид (tie). Итог не зависит от того, в каком порядке дошли сообщения. Снятая отметка остаётся
// записью: иначе устройство, которое долго не было на связи, вернуло бы старую.
//
// На диске, в хранилище устройства (core/localdb.js): <место>/<ключ>
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const { isKey } = require('./base')

// Больше отметок не принимаем: ключей столько, сколько было чатов, а чужое устройство могло бы прислать сколько угодно
const MAX_MARKS = 4096

const isChatKey = (key) => typeof key === 'string' && (key[0] === 'g' || key[0] === 'p') && isKey(key.slice(1))
const isStamp = (ts) => Number.isSafeInteger(ts) && ts > 0

class Marks {
  // type    вид: так он назван в сообщении своим устройствам
  // place   где лежит на диске
  // label   как назвать его в предупреждении
  // clean   (значение) — только нужные поля отметки, без ts; null — она негодна
  // tie     (новая, старая) — верна ли новая, если время одно
  constructor(messenger, { type, place, label, clean, tie }) {
    this.m = messenger
    Object.assign(this, { type, place, label, clean, tie })
    this.later = type + 'Later' // что своё устройство сказало раньше, чем мы ему поверили: лежит на связи
    this.marks = new Map() // ключ чата -> { …, ts }
    this.writes = Promise.resolve() // записи на диск идут по одной
    this.closed = false
  }

  _read(value) {
    const mark = value === null || typeof value !== 'object' || !isStamp(value.ts) ? null : this.clean(value)
    return mark === null ? null : { ...mark, ts: value.ts }
  }

  async open() {
    for (const { key, value } of await this.m.db.range({ gte: this.place + '/', lt: this.place + '0' })) {
      const chat = key.slice(this.place.length + 1)
      const mark = this._read(value)
      if (isChatKey(chat) && mark !== null) this.marks.set(chat, mark)
    }
  }

  async close() {
    this.closed = true
    await this.writes
  }

  // Новая отметка. Время — не раньше прежней, даже если часы ушли назад
  async put(key, value) {
    const old = this.marks.get(key)
    const mark = { ...value, ts: Math.max(this.m.now(), old === undefined ? 0 : old.ts + 1) }
    this.marks.set(key, mark)
    this.m.emit('chats')
    this.m.keyring.review()
    await this._save([[key, mark]])
  }

  // Своё устройство на связи и мы ему верим (review в core/keyring.js): сказать ему все отметки.
  // Сказанное раньше, чем мы ему поверили, разбираем сейчас
  share(link) {
    if (this.closed) return
    const later = link[this.later]
    if (later !== undefined && later !== null) {
      link[this.later] = null
      this.heard(later)
    }
    link.say({ type: this.type, [this.type]: Object.fromEntries(this.marks) }, this.type)
  }

  // Отметки от своего устройства
  heard(message) {
    const said = message === null ? null : message[this.type]
    if (this.closed || said === null || typeof said !== 'object') return
    const entries = Object.entries(said)
    if (entries.length > MAX_MARKS) return
    const changed = []
    for (const [key, value] of entries) {
      const mark = isChatKey(key) ? this._read(value) : null
      const old = this.marks.get(key)
      if (mark === null || (old !== undefined && (mark.ts < old.ts || (mark.ts === old.ts && !this.tie(mark, old))))) continue
      this.marks.set(key, mark)
      changed.push([key, mark])
    }
    if (changed.length === 0) return
    this.m.emit('chats')
    // Новое — и остальным своим устройствам: те, что не на связи друг с другом, узнают через нас
    this.m.keyring.review()
    this._save(changed).catch(() => {})
  }

  _save(list) {
    const run = this.writes.then(async () => {
      const batch = this.m.db.batch()
      for (const [key, mark] of list) batch.put(this.place + '/' + key, mark)
      await batch.flush()
    })
    this.writes = run.catch((err) => {
      if (!this.closed) this.m.emit('warning', this.label + ': ' + err.message)
    })
    return run
  }
}

module.exports = { Marks, isChatKey }
