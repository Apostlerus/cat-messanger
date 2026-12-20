// Напоминания чата «Сохранённые» (с 0.21.0): какие уже сработали и когда следующее.
//
// Сами напоминания — карточки в ленте (core/cards.js), поэтому они есть на всех своих устройствах, и «Готово»
// или «Отложить» на одном доходят до остальных обычной правкой. Здесь только часы этого устройства: сработало всё,
// у чего время настало, а «Готово» ещё не нажато. Kot был выключен — напоминание сработает при запуске (missed).
//
// Событие reminders { due, next } приходит, когда список сработавших изменился: показать появившееся
// и убрать исчезнувшее — дело главного процесса и окна.
//   due   [{ id, pos, msg, text, at, repeat, missed }], раньше наступившие первыми. id — чат, pos и msg — сообщение
//   next  когда сработает следующее; null — больше ничего не ждём
// Событие alarm { at } приходит, когда сменилось время следующего: у лежащего без дела телефона часы этого файла
// стоят, и будит его система (phone/host.js). Проснувшись, он спрашивает check.
// Чаще просыпаться незачем, а реже нельзя: компьютер мог спать, а часы — перевестись
const CHECK = 30 * 1000

class Reminders {
  constructor(messenger) {
    this.m = messenger
    this.items = [] // все невыполненные: { id, pos, msg, text, at, repeat }
    this.shown = '[]' // какие сработавшие показаны последними
    this.due = []
    this.next = null
    this.told = undefined // какое время следующего названо последним
    this.startedAt = 0
    this.started = false
    this.running = null
    this.again = false
    this.timer = null
    this.closed = false
    this._onFeed = ({ id }) => {
      const chat = this.m.chats.get(id)
      if (chat !== undefined && chat.group && this.m.saved.holds(chat)) this.soon()
    }
  }

  // Чаты открыты. Что сработало, пока Kot был выключен, показываем сразу
  async start() {
    this.startedAt = this.m.now()
    this.started = true
    this.m.on('feed', this._onFeed)
    await this.soon()
  }

  state() {
    return { due: this.due, next: this.next }
  }

  // То же, но сначала посмотреть на часы: собственный таймер мог проспать
  check() {
    if (this.started) this._tick()
    return this.state()
  }

  // Перечитать напоминания: лента изменилась. Вызовы идут по очереди
  soon() {
    if (!this.started || this.closed) return Promise.resolve()
    if (this.running !== null) {
      this.again = true
      return this.running
    }
    this.running = this._loop()
      .catch((err) => {
        if (!this.closed) this.m.emit('warning', 'напоминания: ' + err.message)
      })
      .finally(() => {
        this.running = null
      })
    return this.running
  }

  async _loop() {
    do {
      this.again = false
      const items = []
      for (const chat of this.m.saved.all()) {
        for (const entry of await chat.feed.cards('remind', this.m.identity)) {
          // Чужих карточек здесь не бывает, но записи из сети не доверяем
          if (entry.identity !== this.m.identity || entry.card.done !== null) continue
          const { text, at, repeat } = entry.card
          items.push({ id: chat.id, pos: entry.pos, msg: entry.id, text, at, repeat })
        }
        if (this.closed) return
      }
      this.items = items.sort((a, b) => a.at - b.at || (a.msg < b.msg ? -1 : 1))
    } while (this.again)
    this._tick()
  }

  _tick() {
    if (this.closed) return
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    const now = this.m.now()
    this.due = this.items.filter(({ at }) => at <= now).map((item) => ({ ...item, missed: item.at < this.startedAt - this.m.remindLate }))
    const waiting = this.items.find(({ at }) => at > now)
    this.next = waiting === undefined ? null : waiting.at
    if (this.next !== null) {
      this.timer = setTimeout(() => this._tick(), Math.min(CHECK, Math.max(1, this.next - now)))
      if (this.timer.unref) this.timer.unref()
    }
    if (this.next !== this.told) {
      this.told = this.next
      this.m.emit('alarm', { at: this.next })
    }
    const shown = JSON.stringify(this.due)
    if (shown === this.shown) return
    this.shown = shown
    this.m.emit('reminders', this.state())
  }

  close() {
    this.closed = true
    if (this.timer !== null) clearTimeout(this.timer)
    this.m.off('feed', this._onFeed)
  }
}

module.exports = { Reminders }
