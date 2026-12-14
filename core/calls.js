// Звонок один на один: кто кому звонит, ответили ли, и обмен, по которому окна двух устройств
// договариваются о прямом пути для звука и видео. Самих звука и видео здесь нет: их ведёт WebRTC в окне
// (renderer/src/features/call).
//
// Сервера сигнализации нет. Сообщения идут отдельным каналом Protomux по тому же соединению Hyperswarm,
// по которому устройства обмениваются журналами. Каналов на соединении столько, сколько общих баз чатов:
// после смены ключа у чата их несколько, и отставшее устройство знает только прежнюю.
//
// Кто на другом конце. Ключ соединения случайный и об устройстве ничего не говорит, а соединиться
// по теме чата может любой, кто видел приглашение. Поэтому:
//   - номер канала выводится из ключей чата и отпечатка этого соединения. Кто ключей не знает,
//     не угадает номер и по номеру не узнает, какие у нас чаты;
//   - первым сообщением каждая сторона представляется: подписывает ключом устройства отпечаток этого
//     соединения. Подпись не годится ни для другого соединения, ни в обратную сторону, поэтому посредник,
//     которому мы представились, не выдаст себя за нас перед собеседником;
//   - звонок принимается только от устройства собеседника, которое принято в чат и не отозвано.
// Сообщения после представления отдельно не подписываются: соединение зашифровано, и вписаться в него
// нельзя. Окна обмениваются по этому каналу отпечатками своих ключей DTLS, поэтому и шифр звука
// подтверждён: посредник не подставит в него свой ключ.
//
// Ход звонка. Звонят все устройства собеседника; кто ответил первым, с тем и разговор, остальные замолкают.
//   calling    звоним, но ни одно устройство собеседника ещё не отозвалось
//   ringing    у собеседника звонит
//   incoming   звонят нам
//   active     ответили: окна договариваются о пути для звука и разговаривают
//   ended      звонок окончен, рядом причина — чем он кончился для этого устройства:
//     cancelled  звонили мы и передумали          missed     звонили нам, мы не ответили
//     declined   от звонка отказались             elsewhere  ответили или отказались на другом своём устройстве
//     busy       собеседник уже разговаривает     hangup     поговорили и положили трубку
//     no-answer  не ответили                      failed     не нашлось прямого пути для звука
//     offline    никого не было в сети            lost       связь оборвалась во время разговора
// Одно устройство участвует в одном звонке.
//
// Сообщения канала, строки JSON:
//   { type: 'hello', proof }         кто на этом конце
//   { type: 'ring', call, video }    звонок; повторяется на каждом новом соединении, пока не ответили.
//                                    video — звонят с видео: сборки до 0.6.0 этого не пишут и не читают
//   { type: 'ringing', call }        звонок показан человеку
//   { type: 'accept', call }         ответили
//   { type: 'signal', call, data }   обмен окон (WebRTC); ядро его не разбирает
//   { type: 'end', call, reason }    звонок окончен
const Protomux = require('protomux')
const c = require('compact-encoding')
const crypto = require('hypercore-crypto')
const IdentityKey = require('keet-identity-key')
const b4a = require('b4a')
const { verifyProof, hex, unhex } = require('./base')

const PROTOCOL = 'kot/call'
const [NS_CHANNEL, NS_HELLO] = crypto.namespace(PROTOCOL, 2)

// Сколько звонить, пока не ответят
const RING_TIME = 60 * 1000
// Нам звонят, а связь со звонящим пропала: столько ждём, что она вернётся, и считаем звонок пропущенным
const RING_GRACE = 10 * 1000
// Описание пути для звука и видео занимает до десяти килобайт; всё, что больше этого, не от нашего приложения
const MAX_MESSAGE = 64 * 1024
// Сколько сообщений держать, пока связи с собеседником нет
const MAX_OUTBOX = 200
// Сколько при выходе ждать, пока «положил трубку» уйдёт собеседнику
const CLOSE_WAIT = 1000

const isCall = (id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)
const waiting = (call) => call.stage === 'calling' || call.stage === 'ringing'

// Что окно знает о звонке
const view = (call, reason = null) => ({
  id: call.id,
  chatId: call.chat.id,
  outgoing: call.outgoing,
  // Звонок начат с видео. Камеру каждый включает сам, в любом звонке; это только то, как позвонили
  video: call.video,
  stage: call.stage,
  reason,
  at: call.at
})

// Что подписывает сторона, представляясь. initiator — она ли открывала соединение
const helloData = (link, initiator) =>
  b4a.concat([NS_HELLO, unhex(link.key), link.connection.handshakeHash, b4a.from([initiator ? 1 : 0])])

// Канал одной базы чата на одном соединении
class Link {
  constructor(chat, key, connection) {
    this.chat = chat
    this.key = key // ключ базы (hex)
    this.connection = connection
    this.channel = null
    // Кто представился на другом конце (hex); null — ещё никто
    this.identity = null
    this.device = null
    this.rung = null // номер звонка, который мы сюда послали
    this.held = null // звонок отсюда { id, video }, который пока нельзя было принять: кто-то из двоих ещё входит в чат
  }

  send(message) {
    this.channel.messages[0].send(JSON.stringify(message))
  }
}

class Calls {
  // messenger  ядро (core/messenger.js): чаты, ключи устройства, события окну
  constructor(messenger, { ringTime = RING_TIME, ringGrace = RING_GRACE } = {}) {
    this.messenger = messenger
    this.ringTime = ringTime
    this.ringGrace = ringGrace
    this.connections = new Map() // соединение -> ключи баз, по которым канал на нём уже ждёт
    this.links = new Set()
    // Нынешний звонок: { id, chat, outgoing, video, stage, at, device, outbox, timer, grace }.
    // device — устройство собеседника, с которым звонок; null, пока не ответили
    this.call = null
    this.refused = null // от какого звонка человек отказался последним
    this.closed = false
  }

  // ------------------------------------------------------------------ каналы

  addConnection(connection) {
    this.connections.set(connection, new Set())
    connection.on('close', () => this.connections.delete(connection))
    for (const chat of this.messenger.chats.values()) this._listen(chat, connection)
  }

  // Появился чат или новая база у прежнего
  addChat(chat) {
    for (const connection of this.connections.keys()) this._listen(chat, connection)
  }

  // Канал открывают обе стороны. Если у другой этой базы ещё нет, она откажет; когда база у неё
  // появится, она откроет канал сама, и тогда сработает pair
  _listen(chat, connection) {
    const mux = Protomux.from(connection)
    const listening = this.connections.get(connection)
    for (const { key, encryptionKey } of chat.attached) {
      if (listening.has(key)) continue
      listening.add(key)
      const id = crypto.hash([NS_CHANNEL, connection.handshakeHash, unhex(key), unhex(encryptionKey)])
      const open = () => this._open(key, connection, mux, id)
      mux.pair({ protocol: PROTOCOL, id }, open)
      open()
    }
  }

  // Два чата оказались одним (unite в core/messenger.js): каналы и звонок переходят к оставшемуся
  moveChat(from, to) {
    for (const link of this.links) if (link.chat === from) link.chat = to
    if (this.call !== null && this.call.chat === from) this.call.chat = to
  }

  _open(key, connection, mux, id) {
    // Чат спрашиваем здесь, а не при подписке: за это время он мог слиться с другим
    const chat = this.messenger._byKey(key)
    if (this.closed || chat === null) return
    const link = new Link(chat, key, connection)
    link.channel = mux.createChannel({
      protocol: PROTOCOL,
      id,
      messages: [{ encoding: c.string, onmessage: (text) => this._receive(link, text) }],
      onopen: () => {
        const { keyPair, proof } = this.messenger.device
        const signed = IdentityKey.attestData(helloData(link, connection.isInitiator), keyPair, proof)
        link.send({ type: 'hello', proof: hex(signed) })
      },
      onclose: () => this._unlink(link)
    })
    if (link.channel === null) return // такой канал уже открыт
    this.links.add(link)
    link.channel.open()
  }

  // Связь с устройством пропала. Разговору это не мешает: звук идёт своим путём. Входящему звонку мешает:
  // без связи не узнать, что звонивший передумал
  _unlink(link) {
    this.links.delete(link)
    const call = this.call
    if (call === null || call.stage !== 'incoming' || call.grace !== null) return
    if (call.device !== link.device || this._route(call) !== null) return
    call.grace = setTimeout(() => this._finish(call, 'missed'), this.ringGrace)
  }

  // Каналы к устройствам собеседника в этом чате. Своё второе устройство и посторонний с приглашением
  // сюда не попадают
  _peers(chat) {
    return [...this.links].filter((link) => link.chat === chat && link.device !== null && link.identity === chat.peer)
  }

  // Канал к тому устройству, с которым идёт звонок; если их два, берём новый
  _route(call) {
    return this._peers(call.chat).filter((link) => link.device === call.device).pop() || null
  }

  // Можно ли с этим устройством созваниваться: оно принято в чат и не отозвано, и наше тоже. Нового ключа
  // чата (waiting) у него может ещё не быть: звонку это не мешает
  _allowed(link) {
    if (link.identity !== link.chat.peer || this._refusal(link.chat) !== null) return false
    return ['active', 'joining', 'waiting'].includes(link.chat.stateOf(link.device))
  }

  // Почему с этого устройства в этом чате звонить нельзя; null — можно
  _refusal(chat) {
    if (this.messenger.revoked !== null || chat.revoked !== null) return 'Это устройство отозвано: звонить с него нельзя'
    if (!chat.accepted) return 'Вы ещё не вошли в этот чат. Вход завершится, когда создатель чата появится в сети'
    if (!chat.peerJoined) return 'Собеседник ещё не вошёл в чат: позвонить можно будет после этого'
    return null
  }

  // ------------------------------------------------------------------ приём

  _receive(link, text) {
    if (text.length > MAX_MESSAGE) return
    if (this.closed) return
    let m = null
    try {
      m = JSON.parse(text)
    } catch {
      return
    }
    if (m === null || typeof m !== 'object') return

    if (link.device === null) {
      if (m.type === 'hello') this._hello(link, m.proof)
      return
    }
    if (!isCall(m.call) || link.identity !== link.chat.peer) return

    if (m.type === 'ring') this._onRing(link, m.call, m.video === true)
    else if (m.type === 'ringing') this._onRinging(link, m.call)
    else if (m.type === 'accept') this._onAccept(link, m.call)
    else if (m.type === 'signal') this._onSignal(link, m.call, m.data)
    else if (m.type === 'end') this._onEnd(link, m.call, m.reason)
  }

  _hello(link, proof) {
    const who = verifyProof(proof, helloData(link, !link.connection.isInitiator))
    if (who === null) {
      link.channel.close()
      return
    }
    link.identity = who.identity
    link.device = who.device

    const call = this.call
    if (call === null || call.chat !== link.chat || link.identity !== link.chat.peer) return
    // Устройство собеседника появилось в сети, пока мы звоним: у него тоже должно зазвонить
    if (waiting(call)) this._ring(call, link)
    else if (link.device === call.device) this._flush(call)
  }

  _onRing(link, id, video) {
    if (!this._allowed(link)) {
      link.held = { id, video }
      return
    }
    link.held = null
    const call = this.call

    if (call !== null && call.id === id) {
      // Тот же звонок по новому соединению: связь со звонящим вернулась
      if (call.stage === 'incoming' && call.device === link.device) {
        clearTimeout(call.grace)
        call.grace = null
        link.send({ type: 'ringing', call: id })
      }
      return
    }
    if (this.refused === id) {
      // От него уже отказались, но отказ до звонящего не дошёл
      link.send({ type: 'end', call: id, reason: 'declined' })
      return
    }
    if (call !== null && waiting(call) && call.chat === link.chat) {
      // Встречные звонки: оба позвонили друг другу разом. Обе стороны видят оба номера и выбирают один
      // и тот же звонок, с меньшим номером; спрашивать никого не нужно, говорить хотят оба
      if (call.id < id) return
      this._tellAll(call, 'elsewhere')
      this._clear(call)
      this._begin({ id, chat: link.chat, outgoing: false, video, stage: 'active', device: link.device })
      link.send({ type: 'accept', call: id })
      this._changed()
      return
    }
    if (call !== null) {
      link.send({ type: 'end', call: id, reason: 'busy' })
      return
    }

    const incoming = this._begin({ id, chat: link.chat, outgoing: false, video, stage: 'incoming', device: link.device })
    // Звонящий перестанет звонить сам. Этот предел на случай, если его «хватит» не дойдёт
    incoming.timer = setTimeout(() => this._finish(incoming, 'missed'), this.ringTime + this.ringGrace)
    link.send({ type: 'ringing', call: id })
    this._changed()
  }

  _onRinging(link, id) {
    const call = this.call
    if (call === null || call.id !== id || call.stage !== 'calling') return
    call.stage = 'ringing'
    this._changed()
  }

  _onAccept(link, id) {
    if (!this._allowed(link)) return
    const call = this.call
    if (call === null || call.id !== id || !call.outgoing) {
      link.send({ type: 'end', call: id, reason: 'cancelled' })
      return
    }
    if (!waiting(call)) {
      // Ответили сразу на двух устройствах: разговор с тем, что успело первым
      if (call.device !== link.device) link.send({ type: 'end', call: id, reason: 'elsewhere' })
      return
    }
    clearTimeout(call.timer)
    call.stage = 'active'
    call.device = link.device
    this._tellAll(call, 'elsewhere', link.device)
    this._changed()
  }

  _onSignal(link, id, data) {
    const call = this.call
    if (call === null || call.id !== id || call.stage !== 'active' || call.device !== link.device) return
    if (data === null || typeof data !== 'object') return
    this.messenger.emit('signal', { call: id, data })
  }

  _onEnd(link, id, reason) {
    if (link.held !== null && link.held.id === id) link.held = null
    const call = this.call
    if (call === null || call.id !== id) return

    if (waiting(call)) {
      // Отказ на одном устройстве — это отказ человека: остальные тоже замолкают
      if (!this._allowed(link)) return
      this._tellAll(call, 'declined', link.device)
      this._finish(call, reason === 'busy' ? 'busy' : 'declined')
      return
    }
    if (call.device !== link.device) return
    if (call.stage === 'incoming') this._finish(call, ['elsewhere', 'declined'].includes(reason) ? 'elsewhere' : 'missed')
    else this._finish(call, ['elsewhere', 'failed', 'lost'].includes(reason) ? reason : 'hangup')
  }

  // ------------------------------------------------------------------ отправка

  // По одному соединению устройство зовём один раз, хотя каналов на нём может быть несколько
  _ring(call, link) {
    if (this.call !== call || !waiting(call) || !this._allowed(link)) return
    const same = (other) => other.connection === link.connection && other.device === link.device
    if (this._peers(call.chat).some((other) => same(other) && other.rung === call.id)) return
    link.rung = call.id
    link.send({ type: 'ring', call: call.id, video: call.video })
  }

  // Устройству, с которым идёт звонок. Если связи с ним сейчас нет, сообщение дождётся её
  _tell(call, message) {
    const link = this._route(call)
    if (link !== null) link.send(message)
    else if (call.outbox.length < MAX_OUTBOX) call.outbox.push(message)
  }

  _flush(call) {
    for (const message of call.outbox.splice(0)) this._tell(call, message)
  }

  // Звонок окончен для всех устройств собеседника, кроме except
  _tellAll(call, reason, except = null) {
    for (const link of this._peers(call.chat)) {
      if (link.device !== except) link.send({ type: 'end', call: call.id, reason })
    }
  }

  // ------------------------------------------------------------------ ход звонка

  _begin({ id, chat, outgoing, video, stage, device }) {
    this.call = { id, chat, outgoing, video, stage, device, at: Date.now(), outbox: [], timer: null, grace: null }
    return this.call
  }

  _clear(call) {
    clearTimeout(call.timer)
    clearTimeout(call.grace)
  }

  _finish(call, reason) {
    if (this.call !== call) return
    this._clear(call)
    this.call = null
    call.stage = 'ended'
    this.messenger.emit('call', view(call, reason))
  }

  _changed() {
    this.messenger.emit('call', view(this.call))
  }

  // Нынешний звонок или null
  state() {
    return this.call === null ? null : view(this.call)
  }

  // Позвонить собеседнику этого чата, голосом или с видео
  start(chatId, video = false) {
    const chat = this.messenger._chat(chatId)
    const now = this.call
    if (now !== null) {
      // Пока человек нажимал «Позвонить», собеседник позвонил сам
      if (now.stage === 'incoming' && now.chat === chat) return this.accept(now.id)
      throw new Error('Сначала завершите текущий звонок')
    }
    const refusal = this._refusal(chat)
    if (refusal !== null) throw new Error(refusal)

    const call = this._begin({ id: hex(crypto.randomBytes(16)), chat, outgoing: true, video, stage: 'calling', device: null })
    call.timer = setTimeout(() => {
      this._tellAll(call, 'no-answer')
      this._finish(call, call.stage === 'calling' ? 'offline' : 'no-answer')
    }, this.ringTime)
    this._changed()
    for (const link of this._peers(chat)) this._ring(call, link)
    return view(call)
  }

  accept(id) {
    const call = this.call
    if (call === null || call.id !== id) throw new Error('Этот звонок уже окончен')
    if (call.stage !== 'incoming') throw new Error('На этот звонок уже ответили')
    const refusal = this._refusal(call.chat)
    if (refusal !== null) throw new Error(refusal)
    this._clear(call)
    call.timer = call.grace = null
    call.stage = 'active'
    this._tell(call, { type: 'accept', call: id })
    this._changed()
    return view(call)
  }

  // Отказаться, отменить или положить трубку — смотря на каком шаге звонок.
  // reason важен только во время разговора: failed и lost сообщает окно, когда звук не идёт
  end(id, reason = 'hangup') {
    const call = this.call
    if (call === null || call.id !== id) return
    if (waiting(call)) {
      this._tellAll(call, 'cancelled')
      this._finish(call, 'cancelled')
      return
    }
    let why = ['failed', 'lost'].includes(reason) ? reason : 'hangup'
    if (call.stage === 'incoming') {
      this.refused = id
      why = 'declined'
    }
    this._tell(call, { type: 'end', call: id, reason: why })
    this._finish(call, why)
  }

  // Сообщение окна окну собеседника
  signal(id, data) {
    const call = this.call
    if (call === null || call.id !== id || call.stage !== 'active') return
    const message = { type: 'signal', call: id, data }
    if (data === null || typeof data !== 'object' || JSON.stringify(message).length > MAX_MESSAGE) {
      throw new Error('Неверное сообщение звонка')
    }
    this._tell(call, message)
  }

  // Состав устройств чата изменился. Отозванному устройству, своему или чужому, разговор обрывается.
  // Устройство, принятое в чат во время звонка, тоже звонит
  recheck(chat) {
    for (const link of this._peers(chat)) if (link.held !== null) this._onRing(link, link.held.id, link.held.video)
    const call = this.call
    if (call === null || call.chat !== chat) return
    const peer = call.device === null ? 'active' : chat.stateOf(call.device)
    if (chat.revoked !== null || peer === 'revoking' || peer === 'revoked') this.end(call.id)
    else if (waiting(call)) for (const link of this._peers(chat)) this._ring(call, link)
  }

  // Приложение закрывается. На звонящий входящий не отвечаем ничего: его могут принять на другом устройстве
  async close() {
    if (this.call !== null && this.call.stage !== 'incoming') {
      this.end(this.call.id)
      const sent = [...this.connections.keys()].map((connection) => connection.flush().catch(() => {}))
      let timer = null
      await Promise.race([Promise.all(sent), new Promise((resolve) => (timer = setTimeout(resolve, CLOSE_WAIT)))])
      clearTimeout(timer)
    }
    this.closed = true
    if (this.call !== null) this._clear(this.call)
    this.call = null
  }
}

module.exports = { Calls, PROTOCOL }
