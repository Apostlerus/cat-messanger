// Групповой звонок у того, кто его держит: сводит голоса и держит связь с каждым.
//
// Звонок из меню собирает организатор, и всё идёт через него: он зовёт людей по своим чатам на двоих, с ним каждый
// держит связь, его окно сводит голоса и отправляет каждому общий звук. Участники могут не иметь общих чатов.
// Вышел организатор — звонок окончен для всех.
//
// Звонок из группы (room, core/room.js) держит тот, кто его начал, но не навсегда: уходя, он передаёт звонок
// другому участнику (handoff), а пропавшего без слова заменяет первый из оставшихся. Ветки здесь есть у всех
// участников группы, даже у тех, кого не звали: по ветке человеку говорят, что звонок идёт.
//
// Здесь — ветки: по одной на каждого человека. Ветка похожа на звонок один на один (core/calls.js): звонят
// все устройства человека, кто ответил первым, с тем и разговор. Но кончается ветка сама по себе, а звонок живёт,
// пока в нём есть кто-то ещё. Кто вышел, не успел ответить или потерял связь, может вернуться сам: его устройствам
// говорят, что звонок идёт (going).
//
// Участникам держащий рассылает список: кто в звонке и кого ещё зовут. В звонке из меню незнакомым между собой
// людям адреса друг друга не показываем, только имя, которым человек назвал себя сам. Чтобы знакомого узнать,
// рядом стоит метка — хэш номера звонка и личности: проверить по ней можно лишь того, чей адрес уже знаешь.
// Списку участник верит на слово держащему: так же, как верит ему в том, чьи голоса тот сводит.
const crypto = require('hypercore-crypto')
const { hex, unhex } = require('./base')
const { encodeAddress } = require('./codec')
const { t } = require('./lang')

const [NS_PERSON] = crypto.namespace('kot/group-call', 1)

// Сколько человек в звонке вместе с держащим
const MAX_PEOPLE = 10
// Все, кто был в звонке, потеряли связь: столько держащий ждёт, что кто-нибудь вернётся
const ALONE_TIME = 60 * 1000

// Метка человека в этом звонке
const personTag = (call, identity) => hex(crypto.hash([NS_PERSON, unhex(call), unhex(identity)]))

const ringing = (leg) => leg.stage === 'calling' || leg.stage === 'ringing'
const live = (leg) => leg.stage !== 'ended'
// Почему человеку о звонке можно не напоминать: он вышел или отказался сам, или его не звали
const QUIET = ['hangup', 'declined', 'idle']

class Group {
  // calls   все звонки устройства (core/calls.js): каналы, отправка, события окну
  // id, at  номер и начало: у группы, выросшей из разговора вдвоём, они прежние
  // room    группа, из которой звонок (core/groupchat.js); null — звонок из меню
  // term    в который раз звонок из группы сменил держащего
  constructor(calls, { id, at = Date.now(), aloneTime = ALONE_TIME, room = null, term = 0 }) {
    this.calls = calls
    this.id = id
    this.at = at
    this.aloneTime = aloneTime
    this.room = room
    this.term = term
    // Поля звонка, как у разговора вдвоём. Чат у звонка из меню свой у каждой ветки; у звонка из группы — она сама
    this.chat = room
    this.outgoing = true
    this.video = false
    this.stage = 'calling'
    // { id, n, chat, stage, reason, device, session, turn, removed, outbox, timer }
    //   n        номер участника в этом звонке; держащий — 0
    //   stage    calling, ringing, active, ended, как у звонка; moving — звонок перешёл к нам, и человек
    //            вот-вот войдёт в него снова
    //   reason   почему человека в звонке нет; idle — звонок из группы, а его не звали
    //   session  в который раз человек вошёл: у окна на каждый вход своё соединение
    //   turn     в который раз его зовут: отказ от прежнего раза на новый не действует
    //   order    каким по счёту он вошёл в звонок: звонок из группы переходит к тому, кто вошёл раньше всех
    this.legs = []
    this.count = 0 // сколько номеров уже роздано: веток может стать меньше, а номера не повторяются
    this.joins = 0 // сколько раз в звонок входили
    this.started = false // ответил ли хоть кто-нибудь
    this.alone = null
  }

  legOf(chat) {
    return this.legs.find((leg) => leg.chat === chat) || null
  }

  // n — номер, если он у человека уже был: звонок перешёл к нам от другого держащего
  _leg(chat, n = null) {
    if (n === null) n = ++this.count
    else this.count = Math.max(this.count, n)
    const leg = { id: this.id, n, chat, stage: 'ended', reason: null, device: null, chain: null, order: 0 }
    Object.assign(leg, { group: true, video: false, session: 0, turn: 0, removed: false, outbox: [], timer: null, grace: null, said: null })
    this.legs.push(leg)
    return leg
  }

  // Разговор вдвоём становится группой: собеседник уже на связи, и прерывать его не нужно
  adopt(call) {
    const leg = this._leg(call.chat)
    Object.assign(leg, { stage: 'active', device: call.device, session: 1, outbox: call.outbox, order: ++this.joins })
    this.stage = 'active'
    this.started = true
  }

  // Звонок из группы: ветки для всех её участников, у кого их ещё нет. Кто вступил в группу посреди звонка,
  // получает ветку тоже; кого исключили и вернули, того можно звать снова
  // Возвращает, появился ли кто-то новый
  roster() {
    const me = this.calls.messenger.identity
    let fresh = false
    for (const { key } of this.room.now.people) {
      if (key === me) continue
      const chat = this.calls.member(this.room, key)
      const leg = this.legOf(chat)
      if (leg !== null && !leg.removed) continue
      if (leg === null) this._leg(chat).reason = 'idle'
      else Object.assign(leg, { removed: false, reason: 'idle', said: null })
      fresh = true
    }
    return fresh
  }

  // Звонок из группы начат: выбранных зовём, остальным говорим, что он идёт
  open(chats) {
    this.roster()
    this.add(chats)
  }

  // Зовёт людей этих чатов. Кто уже в звонке или кого сейчас зовут, того не трогает
  add(chats) {
    const fresh = chats.filter((chat) => this.legOf(chat) === null || !live(this.legOf(chat)))
    if (1 + this.legs.filter(live).length + fresh.length > MAX_PEOPLE) {
      throw new Error(t('В групповом звонке может быть не больше {maxPeople} человек вместе с вами', { maxPeople: MAX_PEOPLE }))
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

  // Звонит устройствам человека, какие сейчас на связи. Если все они со старой сборкой, ждать нечего. В группе
  // старая сборка канала звонка не открывает вовсе, а на связи она по самой группе
  _ring(leg) {
    const links = this.calls._peers(leg.chat)
    for (const link of links) this.calls._ring(leg, link)
    if (leg.stage !== 'calling') return
    const old = this.room === null ? links.length > 0 && links.every((link) => !link.group) : links.length === 0 && this.calls.outdated(leg.chat)
    if (old) this._drop(leg, 'outdated')
  }

  // Что добавить к звонку, когда зовём человека этой ветки
  ringOf(leg) {
    return { group: this.people(), turn: leg.turn, ...(this.room === null ? {} : { term: this.term, size: this._size() }) }
  }

  // ------------------------------------------------------------------ вести от участников

  // Устройство человека появилось на связи
  onLink(link) {
    let leg = this.legOf(link.chat)
    if (leg === null && this.room !== null && link.chat.member) {
      leg = this._leg(link.chat)
      leg.reason = 'idle'
    }
    if (leg === null) return
    if (ringing(leg)) this._ring(leg)
    else if (leg.stage === 'active' && leg.device === link.device) {
      this.calls._flush(leg)
      link.send(this._list())
    } else if (leg.stage === 'ended' || leg.stage === 'moving') this._tellGoing(leg, link)
  }

  onRinging(link) {
    const leg = this.legOf(link.chat)
    if (leg === null || leg.stage !== 'calling') return
    leg.stage = 'ringing'
    this._changed()
  }

  // Ответил на приглашение, вошёл сам или перешёл к нам от прежнего держащего
  onAccept(link) {
    const leg = this.legOf(link.chat)
    if (leg === null || leg.removed) return link.send({ type: 'end', call: this.id, reason: 'cancelled', over: true })
    if (leg.stage === 'active' && leg.device !== link.device) return link.send({ type: 'end', call: this.id, reason: 'elsewhere' })
    if (leg.stage === 'ended' && 1 + this.legs.filter(live).length >= MAX_PEOPLE) return link.send({ type: 'end', call: this.id, reason: 'full' })
    this._calm(leg)
    // Кто вернулся к новому держащему, остаётся на своём месте в очереди
    if (leg.stage !== 'moving') leg.order = ++this.joins
    Object.assign(leg, { stage: 'active', reason: null, device: link.device, chain: link.chain, outbox: [] })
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
    } else if (leg.stage === 'moving' && this.calls._allowed(link)) {
      // Звонок перешёл к нам, а человек как раз положил трубку
      this._drop(leg, 'hangup')
    }
  }

  // ------------------------------------------------------------------ действия держащего

  signal(n, message, latest) {
    const leg = this.legs.find((one) => one.n === n)
    if (leg !== undefined && leg.stage === 'active') this.calls._tell(leg, message, latest)
  }

  // Ветка окончена: failed и lost сообщает окно, когда звук не идёт; removed — держащий убрал человека
  // или передумал его звать, или человека больше нет в группе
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

  // Держащий положил трубку: звонок окончен для всех, и вернуться в него уже нельзя
  finish() {
    for (const leg of this.legs) {
      this._calm(leg)
      this.calls._tellAll(leg, leg.stage === 'active' ? 'hangup' : 'cancelled', null, true)
      leg.stage = 'ended'
    }
    clearTimeout(this.alone)
  }

  // Держащий звонка из группы уходит: звонок переходит к тому, кто вошёл в него раньше всех и с кем сейчас есть
  // связь. Ему — список людей, остальным — к кому перейти. false — передать некому
  handoff() {
    if (this.room === null) return false
    const heir = this.legs.filter((leg) => leg.stage === 'active' && this.calls._route(leg) !== null).sort((x, y) => x.order - y.order)[0]
    if (heir === undefined) return false
    const term = this.term + 1
    const people = this.legs
      .filter((leg) => live(leg) && leg !== heir)
      .map((leg) => ({ identity: leg.chat.peer, device: leg.device, n: leg.n, order: leg.order, stage: ringing(leg) ? 'calling' : 'active' }))
    this.calls._tell(heir, { type: 'handoff', call: this.id, term, people })
    this.moveAll({ id: this.id, term, holder: heir.chat.peer, device: heir.device }, heir)
    return true
  }

  // Звонок переходит к другому держащему: to — { id, term, holder, device }. Кто в звонке и кого зовут, узнают,
  // куда перейти; кто не в нём, узнают, что этого звонка больше нет. except — тот, кому звонок передан
  moveAll(to, except = null) {
    const moved = { type: 'moved', call: this.id, to: to.id, term: to.term, holder: to.holder, device: to.device }
    for (const leg of this.legs) {
      this._calm(leg)
      if (leg === except) continue
      if (leg.stage === 'active' || leg.stage === 'moving') this.calls._tell(leg, moved)
      else if (ringing(leg)) for (const link of this.calls._peers(leg.chat)) link.send(moved)
      else if (!leg.removed && to.id !== this.id) this.calls._tellAll(leg, 'cancelled', null, true)
      leg.stage = 'ended'
    }
    clearTimeout(this.alone)
  }

  // Звонок перешёл к нам. people — кто в нём был, как его видел прежний держащий: [{ identity, device, n, order, stage }];
  // old — чат с прежним держащим, reason — почему его нет: hangup — ушёл сам, lost — пропал
  inherit(people, old, reason) {
    this.started = true
    this.stage = 'active'
    const me = this.calls.messenger.identity
    const again = []
    for (const one of people) {
      if (one.n === 0 || one.identity === me || one.identity === old.peer) continue
      const chat = this.calls.member(this.room, one.identity)
      if (!chat.member || this.legOf(chat) !== null) continue
      const leg = this._leg(chat, one.n)
      if (one.stage !== 'active') {
        again.push(chat)
        continue
      }
      this.joins = Math.max(this.joins, one.order)
      Object.assign(leg, { stage: 'moving', device: one.device, order: one.order })
      leg.timer = setTimeout(() => this._drop(leg, 'lost'), this.calls.moveWait)
    }
    const gone = this.legOf(old) || this._leg(old)
    gone.reason = reason
    this.roster()
    if (again.length > 0) this.add(again)
    else this._changed()
  }

  // Звонок переходит в другой той же группы, и ведём его уже не мы
  quit() {
    for (const leg of this.legs) {
      this._calm(leg)
      leg.stage = 'ended'
    }
    clearTimeout(this.alone)
  }

  // Каким звонок из группы видят другие держащие (stronger в core/room.js)
  rank() {
    return { lone: this._size() === 1, id: this.id, term: this.term, holder: this.calls.messenger.identity }
  }

  // Сколько человек в звонке вместе с держащим
  _size() {
    return 1 + this.legs.filter((leg) => leg.stage === 'active').length
  }

  // Состав устройств чата изменился: отозванному устройству, своему или чужому, в звонке не место,
  // а принятому в чат — звоним. В звонке из группы так же с участниками группы
  recheck(chat) {
    if (this.room !== null) {
      if (chat === this.room) this._recheckRoom()
      return
    }
    const leg = this.legOf(chat)
    if (leg === null) return
    const peer = leg.device === null ? 'active' : chat.stateOf(leg.device)
    if (chat.revoked !== null || peer === 'revoking' || peer === 'revoked') {
      if (live(leg)) this.release(leg.n, 'removed')
    } else if (ringing(leg)) this._ring(leg)
  }

  _recheckRoom() {
    for (const leg of this.legs) {
      if (leg.removed) continue
      const fits = leg.chat.member && (leg.device === null || leg.chat.trusts({ identity: leg.chat.peer, device: leg.device, chain: leg.chain }))
      if (!fits) this.release(leg.n, 'removed')
      else if (ringing(leg)) this._ring(leg)
    }
    if (this.roster()) this._changed()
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

  // Звонок идёт, и войти можно самому. quiet — напоминать не надо, но дорога назад остаётся. У звонка из группы
  // ещё term и size: по ним другой держащий в той же группе решает, чей звонок остаётся
  _going(leg) {
    const quiet = QUIET.includes(leg.reason)
    return { type: 'going', call: this.id, quiet, ...(this.room === null ? {} : { term: this.term, size: this._size() }) }
  }

  // Говорит это устройствам человека; link — только этому устройству: оно появилось на связи
  _tellGoing(leg, link = null) {
    if (leg.removed) return
    const message = this._going(leg)
    if (link === null) leg.said = JSON.stringify(message)
    for (const one of link === null ? this.calls._peers(leg.chat) : [link]) {
      if (one.group && this.calls._allowed(one)) one.send(message)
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
    // Сколько людей в звонке, видно и тем, кто не в нём: другой держащий в той же группе сравнивает по этому числу.
    // Тем, кто вот-вот перейдёт к нам, это знак, что звонок уже у нас: прежний держащий пропал, ничего им не сказав
    if (this.room !== null) {
      for (const leg of this.legs) {
        const told = leg.stage === 'ended' || leg.stage === 'moving'
        if (told && !leg.removed && leg.said !== JSON.stringify(this._going(leg))) this._tellGoing(leg)
      }
    }
    this.calls._changed()
  }

  _list() {
    return { type: 'group', call: this.id, people: this.people(), ...(this.room === null ? {} : { term: this.term }) }
  }

  // Список, который видят участники. О тех, кто вышел или не ответил, знает только держащий
  people() {
    const { messenger } = this.calls
    const room = this.room !== null
    const me = { n: 0, name: messenger.profile().name, tag: personTag(this.id, messenger.identity), stage: 'active' }
    if (room) Object.assign(me, { identity: messenger.identity, device: messenger.deviceKey, order: 0 })
    const others = this.legs.filter(live).map((leg) => ({
      n: leg.n,
      name: leg.chat.peerName,
      tag: personTag(this.id, leg.chat.peer),
      stage: leg.stage === 'active' ? 'active' : 'calling',
      ...(room ? { identity: leg.chat.peer, device: leg.device, order: leg.order } : {})
    }))
    return [me, ...others]
  }

  // То же для своего окна: со всеми, кого звали, и с причиной, почему человека в звонке нет. Кого в звонок
  // из группы не звали и кто в него не входил, в списке нет
  members() {
    const { messenger } = this.calls
    const address = (identity) => (this.room === null ? null : encodeAddress(unhex(identity)))
    const [me] = this.people()
    const others = this.legs
      .filter((leg) => !leg.removed && leg.reason !== 'idle')
      .map((leg) => ({
        n: leg.n,
        me: false,
        chatId: this.room === null ? leg.chat.id : this.calls.chatWith(leg.chat.peer),
        address: address(leg.chat.peer),
        name: leg.chat.peerName,
        tag: personTag(this.id, leg.chat.peer),
        stage: leg.stage,
        reason: leg.reason,
        session: leg.session
      }))
    const own = { n: 0, name: me.name, tag: me.tag, stage: 'active', me: true, chatId: null, address: address(messenger.identity), reason: null, session: 0 }
    return [own, ...others]
  }
}

module.exports = { Group, personTag, MAX_PEOPLE }
