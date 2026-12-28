// Уведомления о новых сообщениях и о просьбах начать чат: показать, пока Kot не на экране или заперт, и убрать, когда
// прочитано.
//
// Ими занимаются телефон (phone/host.js) и главный процесс компьютера (electron/main.js), одинаково: само уведомление
// показывает система, её просят через ask.
//
// Ядро говорит только «чаты изменились», поэтому здесь список чатов сверяется с тем, о чём уже сказано: выросло
// число непрочитанных, которые зовут человека (waits в core/levels.js: чат бывает и без звука, и «только упоминания»), —
// новое уведомление, обнулилось (прочитали здесь или ответили с другого своего устройства) — убрать.
// То, что не прочитано с прошлого запуска, не новость. А пришедшее, пока ядро поднималось, — новость: связь с
// собеседником бывает раньше, чем список чатов прочитан впервые. Отличает их время прихода.
// У каждого чата уведомление одно, с последним сообщением. Одно и на все просьбы о чате: приглашение в Kot расходится
// по рукам, и просить могут сразу многие. Пока Kot закрыт код-паролем, уведомление не говорит, кто и что написал.
// При «Не беспокоить» компьютер молчит: число видно на значке. На телефоне такого значка нет, а состояние одно на все
// свои устройства, поэтому там уведомление есть, но без звука и плашки (silent).
// Сообщения приходят и пачкой: несколько фото, отправленных сразу, — это несколько сообщений. О первом сказано тут же, а
// дальше то же уведомление меняется раз в PAUSE и не звонит заново (again): Android отбросил бы слишком частые правки, и
// в нём осталось бы не последнее сообщение.
const { t } = require('./lang')
const stickers = require('./stickertext')

const HIDDEN = 'hidden'
// Имя уведомления о просьбах; оно же вместо чата: по нему окно открывает список, где просьбы и стоят
const GUESTS = 'guests'
const LONG = 300
// Не чаще этого меняется одно уведомление, в миллисекундах
const PAUSE = 2000

const short = (address) => address.slice(0, 6) + '…' + address.slice(-4)
const nameOf = (person) => person.contactName || person.name || short(person.address)

function titleOf(chat) {
  if (chat.group !== null) return chat.group.title
  return chat.contactName || chat.peerName || (chat.peer === null ? t('Новый чат') : short(chat.peer))
}

// Стикер назван на своём языке: встроенный — по названию, у своего названия нет
function stickerText(text) {
  const title = stickers.titleOf(text)
  return title === null ? text : t('\u{1F431} Стикер: {title}', { title: t(title) })
}

function pictureText(text) {
  return stickers.isOwn(text, true) ? t('\u{1F431} Стикер') : text || t('Картинка')
}

function textOf({ group, news }) {
  const body = news.voice ? t('Голосовое сообщение') : news.file !== null ? t('Файл: {text}', { text: news.text || news.file }) : news.image ? pictureText(news.text) : stickerText(news.text)
  const author = group === null ? undefined : group.people.find((person) => person.address === news.author)
  return ((author === undefined ? '' : nameOf(author) + ': ') + body).slice(0, LONG)
}

class Notices {
  // list      () — чаты, как их отдаёт ядро (chats.list)
  // guests    () — кто просит о чате по приглашению в Kot
  // ask       (что, параметры) — просьба к системе
  // hidden    не на экране ли сейчас окно
  // locked    закрыт ли Kot код-паролем. Код уже набран верно, а Kot ещё открывается — не закрыт
  // quiet     () — не показывать ли уведомлений совсем
  // silent    () — показывать ли их без звука
  // pause     не чаще какого времени менять одно уведомление. Проверкам долго ждать незачем
  constructor({ list, guests, ask, hidden, locked, quiet = async () => false, silent = async () => false, pause = PAUSE, onerror }) {
    Object.assign(this, { list, guests, ask, hidden, locked, quiet, silent, pause, onerror })
    this.since = null // с какого времени ядро работает; null — ещё не поднялось, и список чатов неполон
    this.known = null // чат -> { waits, notify }: сколько уже учтено и при каком выборе; null — список ещё не читали
    this.asked = null // о чьих просьбах уже сказано: адреса; null — ещё не читали
    this.shown = new Set()
    this.told = new Map() // уведомление -> когда его показали в последний раз
    this.timer = null // ждёт, когда можно будет сменить показанное только что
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
    const before = this.known || new Map(chats.map((chat) => [chat.id, { waits: arrived(chat) >= since ? 0 : chat.waits, notify: chat.notify }]))
    this.known = new Map(chats.map((chat) => [chat.id, { waits: chat.waits, notify: chat.notify }]))
    const waiting = (id) => (this.known.has(id) ? this.known.get(id).waits : 0)
    const asked = this.asked || new Set(guests.filter((guest) => guest.at < since).map((guest) => guest.address))
    this.asked = new Set(guests.map((guest) => guest.address))
    for (const id of [...this.shown]) if (id !== HIDDEN && id !== GUESTS && waiting(id) === 0) await this._hide(id)
    if (this.shown.has(GUESTS) && guests.length === 0) await this._hide(GUESTS)
    if (this.shown.has(HIDDEN) && guests.length === 0 && !chats.some((chat) => chat.waits > 0)) await this._hide(HIDDEN)

    // При открытом окне новое видно и так. Запертое не показывает ничего, даже когда оно на экране
    if (!this.hidden() && !this.locked()) return
    // Чату вернули звук: прежнее непрочитанное — не новость
    const known = (chat) => before.get(chat.id) || { waits: 0, notify: chat.notify }
    const fresh = chats.filter((chat) => chat.notify === known(chat).notify && chat.waits > known(chat).waits)
    const came = guests.filter((guest) => !asked.has(guest.address))
    if ((fresh.length === 0 && came.length === 0) || (await this.quiet())) return
    const how = (await this.silent()) ? { silent: true } : {}
    // Рано менять показанное только что — эти чаты и просьбы остаются новостью до следующего раза
    const keep = (chats, guests) => {
      for (const chat of chats) this.known.set(chat.id, known(chat))
      for (const guest of guests) this.asked.delete(guest.address)
    }
    if (this.locked()) {
      const text = fresh.length === 0 ? t('Вас просят начать чат. Введите код, чтобы посмотреть') : t('Новое сообщение. Введите код, чтобы прочитать')
      if (this._early(HIDDEN)) keep(fresh, came)
      else await this._show(HIDDEN, { chat: '', title: 'Kot', text, count: 0, ...how })
      return
    }
    if (came.length > 0) {
      if (this._early(GUESTS)) keep([], came)
      else await this._show(GUESTS, { chat: GUESTS, ...guestsText(guests), count: guests.length, ...how })
    }
    for (const chat of fresh) {
      const invited = chat.state === 'invited'
      if (!invited && (chat.news === null || chat.news.mine)) continue
      if (this._early(chat.id)) {
        keep([chat], [])
        continue
      }
      await this._show(chat.id, {
        chat: chat.id,
        title: titleOf(chat),
        text: invited ? (chat.group.by === null ? t('Вас зовут в группу') : t('{nameOf} зовёт вас в группу', { nameOf: nameOf(chat.group.by) })) : textOf(chat),
        count: chat.waits,
        ...how
      })
    }
  }

  // Сколько прошло, как это уведомление показали. Часы с тех пор могли перевести назад — тогда считаем, что давно:
  // лучше позвонить лишний раз, чем промолчать, пока они не догонят
  _age(id) {
    const age = Date.now() - (this.told.get(id) ?? -Infinity)
    return age < 0 ? Infinity : age
  }

  // Это уведомление показали только что. Когда его можно будет сменить, посмотрим на чаты ещё раз
  _early(id) {
    const left = this.pause - this._age(id)
    if (left <= 0) return false
    if (this.timer === null) {
      this.timer = setTimeout(() => {
        this.timer = null
        this.soon()
      }, left)
      this.timer.unref?.()
    }
    return true
  }

  async _show(id, params) {
    // Ненамного позже, чем было можно, — это та же пачка
    const again = this._age(id) < this.pause * 1.5
    this.shown.add(id)
    this.told.set(id, Date.now())
    await this.ask('notice.show', { kind: 'message', tag: id, ...params, ...(again ? { again } : {}) })
  }

  async _hide(id) {
    this.shown.delete(id)
    this.told.delete(id)
    await this.ask('notice.hide', { kind: 'message', tag: id })
  }

  // Человек открыл Kot или набрал код: уведомление без слов своё дело сделало
  async seen() {
    if (this.shown.has(HIDDEN)) await this._hide(HIDDEN)
  }

  // Kot закрыли код-паролем или стёрли данные: прежние уведомления с текстом уходят с экрана, и напоминания тоже
  async clear() {
    this.shown.clear()
    this.told.clear()
    clearTimeout(this.timer)
    this.timer = null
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
  if (names.length === 1) return { title: names[0], text: t('Хочет написать вам') }
  return { title: t('Просьбы о чате: {count}', { count: names.length }), text: names.join(', ').slice(0, LONG) }
}

// Когда сюда пришло последнее, чего он ждёт. Переписка со своего другого устройства — не новость
function arrived(chat) {
  if (chat.state === 'invited') return chat.group.askedAt || 0
  return chat.news === null || chat.news.history ? 0 : chat.news.at
}

module.exports = { Notices, titleOf }
