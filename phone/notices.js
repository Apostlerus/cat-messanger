// Уведомления о новых сообщениях и о просьбах начать чат: показать, пока Kot не на экране, и убрать, когда прочитано.
//
// Ядро говорит только «чаты изменились», поэтому здесь список чатов сверяется с тем, о чём уже сказано: выросло
// число непрочитанных — новое уведомление, обнулилось (прочитали здесь или на другом своём устройстве) — убрать.
// То, что не прочитано с прошлого запуска, не новость. А пришедшее, пока ядро поднималось, — новость: связь с
// собеседником бывает раньше, чем список чатов прочитан впервые. Отличает их время прихода.
// У каждого чата уведомление одно, с последним сообщением. Одно и на все просьбы о чате: приглашение в Kot расходится
// по рукам, и просить могут сразу многие. Пока Kot закрыт код-паролем, уведомление не говорит, кто и что написал.
// При «Не беспокоить» уведомлений нет.
const HIDDEN = 'hidden'
// Имя уведомления о просьбах; оно же вместо чата: по нему окно открывает список, где просьбы и стоят
const GUESTS = 'guests'
const LONG = 300

const short = (address) => address.slice(0, 6) + '…' + address.slice(-4)
const nameOf = (person) => person.contactName || person.name || short(person.address)

function titleOf(chat) {
  if (chat.group !== null) return chat.group.title
  return chat.contactName || chat.peerName || (chat.peer === null ? 'Новый чат' : short(chat.peer))
}

function textOf({ group, last }) {
  const body = last.voice ? 'Голосовое сообщение' : last.file !== null ? 'Файл: ' + (last.text || last.file) : last.image ? last.text || 'Картинка' : last.text
  const author = group === null ? undefined : group.people.find((person) => person.address === last.author)
  return ((author === undefined ? '' : nameOf(author) + ': ') + body).slice(0, LONG)
}

class Notices {
  // list      () — чаты, как их отдаёт ядро (chats.list)
  // guests    () — кто просит о чате по приглашению в Kot
  // ask       (что, параметры) — просьба к системе
  // hidden    не на экране ли сейчас окно
  // locked    закрыт ли Kot код-паролем
  // quiet     () — стоит ли «Не беспокоить»
  constructor({ list, guests, ask, hidden, locked, quiet, onerror }) {
    Object.assign(this, { list, guests, ask, hidden, locked, quiet, onerror })
    this.since = null // с какого времени ядро работает; null — ещё не поднялось, и список чатов неполон
    this.known = null // чат -> сколько непрочитанных уже учтено; null — список ещё не читали
    this.asked = null // о чьих просьбах уже сказано: адреса; null — ещё не читали
    this.shown = new Set()
    this.running = null
    this.again = false
  }

  // Ядро поднялось; since — когда его начали поднимать
  begin(since) {
    this.since = since
    return this.soon()
  }

  // Что-то изменилось. Вызовы идут по очереди, лишние сливаются
  soon() {
    if (this.since === null) return Promise.resolve()
    if (this.running !== null) {
      this.again = true
      return this.running
    }
    this.running = this._loop()
      .catch((err) => this.onerror(err))
      .finally(() => {
        this.running = null
      })
    return this.running
  }

  async _loop() {
    do {
      this.again = false
      await this._update()
    } while (this.again)
  }

  async _update() {
    const { since } = this
    const chats = await this.list()
    const guests = await this.guests()
    // Пока читали список, данные стёрли
    if (since !== this.since) return
    const before = this.known || new Map(chats.map((chat) => [chat.id, arrived(chat) >= since ? 0 : waiting(chat)]))
    this.known = new Map(chats.map((chat) => [chat.id, waiting(chat)]))
    const asked = this.asked || new Set(guests.filter((guest) => guest.at < since).map((guest) => guest.address))
    this.asked = new Set(guests.map((guest) => guest.address))
    for (const id of [...this.shown]) if (id !== HIDDEN && id !== GUESTS && !this.known.get(id)) await this._hide(id)
    if (this.shown.has(GUESTS) && guests.length === 0) await this._hide(GUESTS)
    if (this.shown.has(HIDDEN) && guests.length === 0 && ![...this.known.values()].some((count) => count > 0)) await this._hide(HIDDEN)

    // При открытом окне новое видно и так
    if (!this.hidden()) return
    const fresh = chats.filter((chat) => waiting(chat) > (before.get(chat.id) || 0))
    const came = guests.filter((guest) => !asked.has(guest.address))
    if ((fresh.length === 0 && came.length === 0) || (await this.quiet())) return
    if (this.locked()) {
      const text = fresh.length === 0 ? 'Вас просят начать чат. Введите код, чтобы посмотреть' : 'Новое сообщение. Введите код, чтобы прочитать'
      await this._show(HIDDEN, { chat: '', title: 'Kot', text, count: 0 })
      return
    }
    if (came.length > 0) await this._show(GUESTS, { chat: GUESTS, ...guestsText(guests), count: guests.length })
    for (const chat of fresh) {
      const invited = chat.state === 'invited'
      if (!invited && (chat.last === null || chat.last.mine)) continue
      await this._show(chat.id, {
        chat: chat.id,
        title: titleOf(chat),
        text: invited ? (chat.group.by === null ? 'Вас зовут' : nameOf(chat.group.by) + ' зовёт вас') + ' в группу' : textOf(chat),
        count: chat.unread
      })
    }
  }

  async _show(id, params) {
    this.shown.add(id)
    await this.ask('notice.show', { kind: 'message', tag: id, ...params })
  }

  async _hide(id) {
    this.shown.delete(id)
    await this.ask('notice.hide', { kind: 'message', tag: id })
  }

  // Человек открыл Kot: уведомление без слов своё дело сделало
  async seen() {
    if (this.shown.has(HIDDEN)) await this._hide(HIDDEN)
  }

  // Kot закрыли код-паролем или стёрли данные: прежние уведомления с текстом уходят с экрана, и напоминания тоже
  async clear() {
    this.shown.clear()
    await this.ask('notice.clear', {})
  }

  // Данные стёрты: чаты, о которых шла речь, больше не существуют
  async reset() {
    this.since = null
    this.known = null
    this.asked = null
    await this.clear()
  }
}

// Просьбы о чате: одна — с именем, несколько — числом
function guestsText(guests) {
  const names = guests.map((guest) => guest.name || short(guest.address))
  if (names.length === 1) return { title: names[0], text: 'Хочет написать вам' }
  return { title: 'Просьбы о чате: ' + names.length, text: names.join(', ').slice(0, LONG) }
}

// Сколько в чате ждёт человека: непрочитанное или приглашение в группу
const waiting = (chat) => (chat.state === 'invited' ? 1 : chat.unread)

// Когда сюда пришло последнее, чего он ждёт. Переписка со своего другого устройства — не новость
function arrived(chat) {
  if (chat.state === 'invited') return chat.group.askedAt || 0
  return chat.last === null || chat.last.history ? 0 : chat.last.at
}

module.exports = { Notices }
