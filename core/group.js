// Групповой звонок у того, кто его собрал.
//
// Групповой переписки в Kot нет, и участники могут не иметь общих чатов. Зато у каждого есть чат с организатором,
// поэтому всё идёт через него: он зовёт, с ним каждый держит связь, его окно сводит голоса и отправляет каждому
// общий звук. Вышел организатор — звонок окончен для всех.
//
// Здесь — ветки: по одной на каждого, кого позвали. Ветка похожа на звонок один на один (core/calls.js): звонят
// все устройства человека, кто ответил первым, с тем и разговор. Но кончается ветка сама по себе, а звонок живёт,
// пока в нём есть кто-то ещё. Кто вышел, не успел ответить или потерял связь, может вернуться сам: его устройствам
// говорят, что звонок идёт (going).
//
// Участникам организатор рассылает список: кто в звонке и кого ещё зовут. Незнакомым между собой людям адреса
// друг друга не показываем, только имя, которым человек назвал себя сам. Чтобы знакомого узнать, рядом
// стоит метка — хэш номера звонка и личности: проверить по ней можно лишь того, чей адрес уже знаешь.
// Списку участник верит на слово организатору: так же, как верит ему в том, чьи голоса тот сводит.
const crypto = require('hypercore-crypto')
const { hex, unhex } = require('./base')

const [NS_PERSON] = crypto.namespace('kot/group-call', 1)

// Сколько человек в звонке вместе с организатором
const MAX_PEOPLE = 10
// Все, кто был в звонке, потеряли связь: столько организатор ждёт, что кто-нибудь вернётся
const ALONE_TIME = 60 * 1000

// Метка человека в этом звонке
const personTag = (call, identity) => hex(crypto.hash([NS_PERSON, unhex(call), unhex(identity)]))

const ringing = (leg) => leg.stage === 'calling' || leg.stage === 'ringing'
const live = (leg) => leg.stage !== 'ended'

class Group {
  // calls   все звонки устройства (core/calls.js): каналы, отправка, события окну
  // id, at  номер и начало: у группы, выросшей из разговора вдвоём, они прежние
  constructor(calls, { id, at = Date.now(), aloneTime = ALONE_TIME }) {
    this.calls = calls
    this.id = id
    this.at = at
    this.aloneTime = aloneTime
    // Поля звонка, как у разговора вдвоём. Чата у группы нет: он свой у каждой ветки
    this.chat = null
    this.outgoing = true
    this.video = false
    this.stage = 'calling'
    // { id, n, chat, stage, reason, device, session, turn, removed, outbox, timer }
    //   n        номер участника в этом звонке; организатор — 0
    //   session  в который раз человек вошёл: у окна на каждый вход своё соединение
    //   turn     в который раз его зовут: отказ от прежнего раза на новый не действует
    this.legs = []
    this.count = 0 // сколько номеров уже роздано: веток может стать меньше, а номера не повторяются
    this.started = false // ответил ли хоть кто-нибудь
    this.alone = null
  }

  legOf(chat) {
    return this.legs.find((leg) => leg.chat === chat) || null
  }

  _leg(chat) {
    const leg = { id: this.id, n: ++this.count, chat, stage: 'ended', reason: null, device: null }
    Object.assign(leg, { group: true, video: false, session: 0, turn: 0, removed: false, outbox: [], timer: null, grace: null })
    this.legs.push(leg)
    return leg
  }

  // Разговор вдвоём становится группой: собеседник уже на связи, и прерывать его не нужно
  adopt(call) {
    const leg = this._leg(call.chat)
    Object.assign(leg, { stage: 'active', device: call.device, session: 1, outbox: call.outbox })
    this.stage = 'active'
    this.started = true
  }

  // Зовёт людей этих чатов. Кто уже в звонке или кого сейчас зовут, того не трогает
  add(chats) {
    const fresh = chats.filter((chat) => this.legOf(chat) === null || !live(this.legOf(chat)))
    if (1 + this.legs.filter(live).length + fresh.length > MAX_PEOPLE) {
      throw new Error('В групповом звонке может быть не больше ' + MAX_PEOPLE + ' человек вместе с вами')
    }
    for (const chat of fresh) {
      const leg = this.legOf(chat) || this._leg(chat)
      Object.assign(leg, { stage: 'calling', reason: null, device: null, removed: false, outbox: [] })
      leg.turn++
      leg.timer = setTimeout(() => {
        this.calls._tellAll(leg, 'no-answer')
        this._drop(leg, leg.stage === 'calling' ? 'offline' : 'no-answer')
      }, this.calls.ringTime)
      for (const link of this.calls._peers(chat)) link.rung = null
    }
    this._changed()
    for (const chat of fresh) this._ring(this.legOf(chat))
  }

  // Звонит устройствам человека, какие сейчас на связи. Если все они со старой сборкой, ждать нечего
  _ring(leg) {
    const links = this.calls._peers(leg.chat)
    for (const link of links) this.calls._ring(leg, link)
    if (leg.stage === 'calling' && links.length > 0 && links.every((link) => !link.group)) this._drop(leg, 'outdated')
  }

  // ------------------------------------------------------------------ вести от участников

  // Устройство приглашённого появилось на связи
  onLink(link) {
    const leg = this.legOf(link.chat)
    if (leg === null) return
    if (ringing(leg)) this._ring(leg)
    else if (leg.stage === 'active' && leg.device === link.device) {
      this.calls._flush(leg)
      link.send(this._list())
    } else if (leg.stage === 'ended') this._tellGoing(leg)
  }

  onRinging(link) {
    const leg = this.legOf(link.chat)
    if (leg === null || leg.stage !== 'calling') return
    leg.stage = 'ringing'
    this._changed()
  }

  // Ответил на приглашение или вошёл сам
  onAccept(link) {
    const leg = this.legOf(link.chat)
    if (leg === null || leg.removed) return link.send({ type: 'end', call: this.id, reason: 'cancelled', over: true })
    if (leg.stage === 'active' && leg.device !== link.device) return link.send({ type: 'end', call: this.id, reason: 'elsewhere' })
    if (leg.stage === 'ended' && 1 + this.legs.filter(live).length >= MAX_PEOPLE) return link.send({ type: 'end', call: this.id, reason: 'full' })
    this._calm(leg)
    Object.assign(leg, { stage: 'active', reason: null, device: link.device, outbox: [] })
    leg.session++
    this.started = true
    this.calls._tellAll(leg, 'elsewhere', link.device)
    this._changed()
  }

  onSignal(link, data) {
    const leg = this.legOf(link.chat)
    if (leg === null || leg.stage !== 'active' || leg.device !== link.device) return
    this.calls.messenger.emit('signal', { call: this.id, member: leg.n, data })
  }

  onEnd(link, reason) {
    const leg = this.legOf(link.chat)
    if (leg === null) return
    if (ringing(leg)) {
      if (!this.calls._allowed(link)) return
      // Отказ на одном устройстве — это отказ человека: остальные тоже замолкают
      this.calls._tellAll(leg, 'declined', link.device)
      this._drop(leg, reason === 'busy' ? 'busy' : 'declined')
    } else if (leg.stage === 'active' && leg.device === link.device) {
      this._drop(leg, ['failed', 'lost'].includes(reason) ? reason : 'hangup')
    }
  }

  // ------------------------------------------------------------------ действия организатора

  signal(n, message, latest) {
    const leg = this.legs.find((one) => one.n === n)
    if (leg !== undefined && leg.stage === 'active') this.calls._tell(leg, message, latest)
  }

  // Ветка окончена: failed и lost сообщает окно, когда звук не идёт; removed — организатор убрал человека
  // или передумал его звать
  release(n, reason) {
    const leg = this.legs.find((one) => one.n === n)
    if (leg === undefined) return
    const removed = reason === 'removed'
    if (removed) leg.removed = true
    if (leg.stage === 'active') this.calls._tell(leg, { type: 'end', call: this.id, reason, over: removed })
    else if (ringing(leg) || removed) this.calls._tellAll(leg, 'cancelled', null, removed)
    if (live(leg)) this._drop(leg, reason)
    else this._changed()
  }

  // Организатор положил трубку: звонок окончен для всех, и вернуться в него уже нельзя
  finish() {
    for (const leg of this.legs) {
      this._calm(leg)
      this.calls._tellAll(leg, leg.stage === 'active' ? 'hangup' : 'cancelled', null, true)
      leg.stage = 'ended'
    }
    clearTimeout(this.alone)
  }

  // Состав устройств чата изменился: отозванному устройству, своему или чужому, в звонке не место,
  // а принятому в чат — звоним
  recheck(chat) {
    const leg = this.legOf(chat)
    if (leg === null) return
    const peer = leg.device === null ? 'active' : chat.stateOf(leg.device)
    if (chat.revoked !== null || peer === 'revoking' || peer === 'revoked') {
      if (live(leg)) this.release(leg.n, 'removed')
    } else if (ringing(leg)) this._ring(leg)
  }

  // Два чата оказались одним. Если звали в обоих, остаётся та ветка, что дальше продвинулась
  moveChat(from, to) {
    const moved = this.legOf(from)
    if (moved === null) return
    const other = this.legOf(to)
    moved.chat = to
    if (other === null) return
    const extra = other.stage === 'active' ? moved : other
    this._calm(extra)
    this.legs.splice(this.legs.indexOf(extra), 1)
    this._changed()
  }

  // ------------------------------------------------------------------ внутри

  _calm(leg) {
    clearTimeout(leg.timer)
    leg.timer = null
  }

  _drop(leg, reason) {
    this._calm(leg)
    Object.assign(leg, { stage: 'ended', reason, device: null, outbox: [] })
    if (!leg.removed) this._tellGoing(leg)
    this._changed()
  }

  // Говорит устройствам человека, что звонок идёт и войти можно самому. quiet — он вышел или отказался сам:
  // напоминать ему не надо, но дорога назад остаётся
  _tellGoing(leg) {
    if (leg.removed) return
    const quiet = leg.reason === 'hangup' || leg.reason === 'declined'
    for (const link of this.calls._peers(leg.chat)) {
      if (link.group && this.calls._allowed(link)) link.send({ type: 'going', call: this.id, quiet })
    }
  }

  // Что-то изменилось: решает, жив ли звонок, рассылает список и говорит окну
  _changed() {
    if (this.calls.call !== this) return
    const left = this.legs.filter(live)
    clearTimeout(this.alone)
    this.alone = null
    if (left.length === 0) {
      const lost = this.legs.some((leg) => leg.reason === 'lost' || leg.reason === 'failed')
      if (!this.started || !lost) return this.calls.end(this.id, this.started ? 'hangup' : 'nobody')
      this.alone = setTimeout(() => this.calls.end(this.id), this.aloneTime)
    }
    this.stage = this.started ? 'active' : left.some((leg) => leg.stage === 'ringing') ? 'ringing' : 'calling'
    const list = this._list()
    for (const leg of left) if (leg.stage === 'active') this.calls._tell(leg, list, true)
    this.calls._changed()
  }

  _list() {
    return { type: 'group', call: this.id, people: this.people() }
  }

  // Список, который видят участники. О тех, кто вышел или не ответил, знает только организатор
  people() {
    const { messenger } = this.calls
    const me = { n: 0, name: messenger.profile().name, tag: personTag(this.id, messenger.identity), stage: 'active' }
    const others = this.legs.filter(live).map((leg) => ({
      n: leg.n,
      name: leg.chat.peerName,
      tag: personTag(this.id, leg.chat.peer),
      stage: leg.stage === 'active' ? 'active' : 'calling'
    }))
    return [me, ...others]
  }

  // То же для своего окна: со всеми, кого звали, и с причиной, почему человека в звонке нет
  members() {
    const [me] = this.people()
    const others = this.legs
      .filter((leg) => !leg.removed)
      .map((leg) => ({
        n: leg.n,
        me: false,
        chatId: leg.chat.id,
        name: leg.chat.peerName,
        tag: personTag(this.id, leg.chat.peer),
        stage: leg.stage,
        reason: leg.reason,
        session: leg.session
      }))
    return [{ ...me, me: true, chatId: null, reason: null, session: 0 }, ...others]
  }
}

module.exports = { Group, personTag, MAX_PEOPLE }
