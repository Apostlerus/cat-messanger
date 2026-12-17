// Закреплённые чаты: они стоят в списке сверху, одинаково на всех своих устройствах.
//
// Почему не в личной базе. Правило базы (apply) должно быть одинаковым у всех сборок, иначе вид базы у них
// разойдётся (docs/decisions.md), а новой записи сборки до 0.20.2 не знают. Поэтому закрепление, как и профиль
// (core/profiles.js), лежит на диске устройства и ходит к своим устройствам по каналу kot/devices (core/handover.js):
//   { type: 'pins', pins: { <ключ чата>: { on, ts } } }   все отметки разом. Сборки до 0.20.2 его не замечают
// Слушаем только своё устройство, которому верим (trustsLink в core/keyring.js).
//
// Ключ чата одинаков на всех своих устройствах, хотя id чата у каждого свой:
//   g<имя группы>        у группы — её имя для компьютеров (gid), одно у всех участников
//   p<личность>          у чата на двоих — собеседник: чат с одним человеком всегда один (unite в core/messenger.js)
// Отметку меняют с разных устройств и не всегда на связи, поэтому из двух верна более поздняя, а при равном
// времени — «закреплён». Итог не зависит от того, в каком порядке дошли сообщения. Снятая отметка остаётся
// записью { on: false, ts }: иначе устройство, которое долго не было на связи, вернуло бы старую.
// Закреплённые стоят в порядке закрепления: последний закреплённый — первым.
//
// На диске, в хранилище устройства (core/localdb.js): pin/<ключ> { on, ts }
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const { isKey } = require('./base')

// Больше отметок не принимаем: ключей столько, сколько было чатов, а чужое устройство могло бы прислать сколько угодно
const MAX_PINS = 4096

const isPinKey = (key) => typeof key === 'string' && (key[0] === 'g' || key[0] === 'p') && isKey(key.slice(1))
const isMark = (mark) => mark !== null && typeof mark === 'object' && typeof mark.on === 'boolean' && Number.isSafeInteger(mark.ts) && mark.ts > 0

// Какая из двух отметок верна: более поздняя, при равном времени — «закреплён»
const newer = (next, old) => old === undefined || next.ts > old.ts || (next.ts === old.ts && next.on && !old.on)

class Pins {
  constructor(messenger) {
    this.m = messenger
    this.marks = new Map() // ключ чата -> { on, ts }
    this.writes = Promise.resolve() // записи на диск идут по одной
    this.closed = false
  }

  async open() {
    for (const { key, value } of await this.m.db.range({ gte: 'pin/', lt: 'pin0' })) {
      const pin = key.slice('pin/'.length)
      if (isPinKey(pin) && isMark(value)) this.marks.set(pin, { on: value.on, ts: value.ts })
    }
  }

  async close() {
    this.closed = true
    await this.writes
  }

  // Когда чат закрепили; null — не закреплён
  at(key) {
    const mark = key === null ? undefined : this.marks.get(key)
    return mark === undefined || !mark.on ? null : mark.ts
  }

  // Закрепить (on) или открепить чат. Время — не раньше прежней отметки, даже если часы ушли назад
  async set(key, on) {
    if (!isPinKey(key)) throw new Error('Этот чат нельзя закрепить: собеседник ещё неизвестен')
    const old = this.marks.get(key)
    if (old !== undefined && old.on === on) return
    const mark = { on, ts: Math.max(this.m.now(), old === undefined ? 0 : old.ts + 1) }
    this.marks.set(key, mark)
    this.m.emit('chats')
    this.m.keyring.review()
    await this._save([[key, mark]])
  }

  // Своё устройство на связи и мы ему верим (review в core/keyring.js): сказать ему все отметки.
  // Сказанное раньше, чем мы ему поверили, разбираем сейчас
  share(link) {
    if (this.closed) return
    const later = link.pinsLater
    if (later !== undefined && later !== null) {
      link.pinsLater = null
      this.heard(later)
    }
    link.say({ type: 'pins', pins: Object.fromEntries(this.marks) }, 'pins')
  }

  // Отметки от своего устройства
  heard(message) {
    if (this.closed || message === null || typeof message.pins !== 'object' || message.pins === null) return
    const entries = Object.entries(message.pins)
    if (entries.length > MAX_PINS) return
    const changed = []
    for (const [key, value] of entries) {
      if (!isPinKey(key) || !isMark(value)) continue
      const mark = { on: value.on, ts: value.ts }
      if (!newer(mark, this.marks.get(key))) continue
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
      for (const [key, mark] of list) batch.put('pin/' + key, mark)
      await batch.flush()
    })
    this.writes = run.catch((err) => {
      if (!this.closed) this.m.emit('warning', 'закрепление: ' + err.message)
    })
    return run
  }
}

module.exports = { Pins, isPinKey }
