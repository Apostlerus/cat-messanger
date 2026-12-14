// Звонок: кто кому звонит, ответили ли, и обмен, по которому окна двух устройств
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
// Групповой звонок собирает один человек, организатор, и держит связь с каждым; его сторона — в core/group.js.
// Для участника это тот же звонок с одним устройством, только со списком людей. Отличий три:
//   - звонок живёт и без участника: вышел, не успел ответить или потерял связь — можно войти снова (going);
//   - причин у конца больше: nobody — никто не ответил; removed — организатор убрал; full — мест нет;
//     outdated — у приглашённого старая сборка. Последняя и nobody бывают только у организатора;
//   - разговор вдвоём может стать группой на ходу. Организатором становится тот, кто добавляет людей,
//     и сперва он спрашивает собеседника (host): вдруг тот в этот же миг делает то же самое.
//
// Сообщения канала, строки JSON:
//   { type: 'hello', proof, group }  кто на этом конце; group — умеет ли групповой звонок (сборки с 0.7.0)
//   { type: 'ring', call, video }    звонок; повторяется на каждом новом соединении, пока не ответили.
//                                    video — звонят с видео: сборки до 0.6.0 этого не пишут и не читают
//   { type: 'ringing', call }        звонок показан человеку
//   { type: 'accept', call }         ответили
//   { type: 'signal', call, data }   обмен окон (WebRTC); ядро его не разбирает
//   { type: 'end', call, reason }    звонок окончен
// Только в групповом звонке и только тем, кто его умеет:
//   { type: 'ring', call, group, turn }  приглашение: group — список людей, turn — который раз зовут
//   { type: 'host', call }               можно ли мне собрать группу из нашего разговора
//   { type: 'hosted', call, ok }         ответ на это
//   { type: 'group', call, people }      список людей изменился
//   { type: 'going', call, quiet }       звонок идёт, войти можно самому, послав accept
//   { type: 'end', call, reason, over }  over — вернуться в него уже нельзя
const Protomux = require('protomux')
const c = require('compact-encoding')
const crypto = require('hypercore-crypto')
const IdentityKey = require('keet-identity-key')
const b4a = require('b4a')
const { verifyProof, cleanName, isName, isKey, hex, unhex } = require('./base')
const { Group, personTag, MAX_PEOPLE } = require('./group')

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
// Сколько ждать, пока собеседник согласится, что группу из разговора собираем мы
const HOST_WAIT = 5000

const isCall = (id) => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)
const waiting = (call) => call.stage === 'calling' || call.stage === 'ringing'

// Список людей, пришедший от организатора. Что не похоже на правду, выбрасываем: имена люди дают себе сами
const peopleFrom = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((one) => one !== null && typeof one === 'object' && Number.isInteger(one.n) && isKey(one.tag))
    .slice(0, MAX_PEOPLE)
    .map(({ n, name, tag, stage }) => {
      const clean = cleanName(name)
      return { n, name: isName(clean) ? clean : '', tag, stage: stage === 'active' ? 'active' : 'calling' }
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
    this.group = false // умеет ли устройство на том конце групповой звонок
    this.rung = null // номер звонка, который мы сюда послали
    this.held = null // звонок отсюда { id, video, people, turn }, который пока нельзя было принять: кто-то из двоих ещё входит в чат
  }

  send(message) {
    this.channel.messages[0].send(JSON.stringify(message))
  }
}

class Calls {
  // messenger  ядро (core/messenger.js): чаты, ключи устройства, события окну
  constructor(messenger, { ringTime = RING_TIME, ringGrace = RING_GRACE, aloneTime } = {}) {
    this.messenger = messenger
    this.ringTime = ringTime
    this.ringGrace = ringGrace
    this.aloneTime = aloneTime
    this.connections = new Map() // соединение -> ключи баз, по которым канал на нём уже ждёт
    this.links = new Set()
    // Нынешний звонок: { id, chat, outgoing, video, stage, at, device, people, turn, outbox, timer, grace }.
    //   device  устройство собеседника, с которым звонок; null, пока не ответили
    //   people  список людей в групповом звонке, куда позвали нас; null — говорим вдвоём
    // Или Group: групповой звонок, который собрали мы
    this.call = null
    this.refused = null // от какого звонка человек отказался последним
    // Групповые звонки, которые идут без нас, а войти в них можно: чат с организатором -> { id, device, quiet }
    this.going = new Map()
    this.asking = null // ждём согласия собеседника собрать группу: { call, done }
    this.closed = false
  }

  // ------------------------------------------------------------------ каналы

  addConnection(connection) {
    this.connections.set(connection, new Set())
    connection.on('close', () => this.connections.delete(connection))
    for (const chat of this.messenger.twosomes) this._listen(chat, connection)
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
    if (this.call instanceof Group) this.call.moveChat(from, to)
    else if (this.call !== null && this.call.chat === from) this.call.chat = to
    if (this.going.has(from)) {
      this.going.set(to, this.going.get(from))
      this.going.delete(from)
      this._tellWindow()
    }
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
        link.send({ type: 'hello', proof: hex(signed), group: true })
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
    if (link.device !== null && !link.group) this.messenger.groups.review()
    // Идёт ли ещё звонок, куда нас звали, без связи не узнать. Вернётся — организатор скажет снова
    const going = this.going.get(link.chat)
    if (going !== undefined && going.device === link.device && this._route({ ...going, chat: link.chat }) === null) this._forget(link.chat)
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

  // На связи ли у собеседника устройство со сборкой до 0.7.0: групповых звонков она не знает, а групп и подавно
  old(chat) {
    return this._peers(chat).some((link) => this._allowed(link) && !link.group)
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
      if (m.type === 'hello') this._hello(link, m.proof, m.group === true)
      return
    }
    if (!isCall(m.call) || link.identity !== link.chat.peer) return

    // Звонок окончен совсем, или человек вошёл в него с другого своего устройства
    const gone = m.type === 'end' && (m.over === true || m.reason === 'elsewhere')
    if (gone && this.going.has(link.chat) && this.going.get(link.chat).id === m.call) this._forget(link.chat)
    if (m.type === 'ring') {
      const people = Array.isArray(m.group) ? peopleFrom(m.group) : null
      this._onRing(link, { id: m.call, video: m.video === true, people, turn: Number.isInteger(m.turn) ? m.turn : 0 })
      return
    }
    if (m.type === 'going') this._onGoing(link, m.call, m.quiet === true)
    else if (this.call instanceof Group) {
      if (this.call.id !== m.call) {
        // Нас зовут вернуться или отвечают на то, чего уже нет
        if (m.type === 'accept') link.send({ type: 'end', call: m.call, reason: 'cancelled', over: true })
      } else if (m.type === 'end') this.call.onEnd(link, m.reason)
      else if (!this._allowed(link)) return
      else if (m.type === 'ringing') this.call.onRinging(link)
      else if (m.type === 'accept') this.call.onAccept(link)
      else if (m.type === 'signal' && m.data !== null && typeof m.data === 'object') this.call.onSignal(link, m.data)
    } else if (m.type === 'ringing') this._onRinging(link, m.call)
    else if (m.type === 'accept') this._onAccept(link, m.call)
    else if (m.type === 'signal') this._onSignal(link, m.call, m.data)
    else if (m.type === 'end') this._onEnd(link, m.call, m.reason, m.over === true)
    else if (m.type === 'host') this._onHost(link, m.call)
    else if (m.type === 'hosted') this._onHosted(link, m.call, m.ok === true)
    else if (m.type === 'group') this._onGroup(link, m.call, m.people)
  }

  _hello(link, proof, group) {
    const who = verifyProof(proof, helloData(link, !link.connection.isInitiator))
    if (who === null) {
      link.channel.close()
      return
    }
    link.identity = who.identity
    link.device = who.device
    link.group = group
    if (!group) this.messenger.groups.review() // приглашённому в группу нужна новая версия

    const call = this.call
    if (call === null || link.identity !== link.chat.peer) return
    if (call instanceof Group) return call.onLink(link)
    if (call.chat !== link.chat) return
    // Устройство собеседника появилось в сети, пока мы звоним: у него тоже должно зазвонить
    if (waiting(call)) this._ring(call, link)
    else if (link.device === call.device) this._flush(call)
  }

  _onRing(link, ring) {
    const { id, video, people, turn } = ring
    if (!this._allowed(link)) {
      link.held = ring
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
    if (this.refused === id + turn) {
      // От него уже отказались, но отказ до звонящего не дошёл
      link.send({ type: 'end', call: id, reason: 'declined' })
      return
    }
    if (call !== null && people !== null && waiting(call) && call.chat === link.chat) {
      // Мы звоним человеку, а он в это время собирает группу и зовёт нас: наш звонок уже не нужен
      this._tellAll(call, 'cancelled')
      this._clear(call)
      this.call = null
      return this._onRing(link, ring)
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

    this.going.delete(link.chat)
    const incoming = this._begin({ id, chat: link.chat, outgoing: false, video, stage: 'incoming', device: link.device, people, turn })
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
      link.send({ type: 'end', call: id, reason: 'cancelled', over: true })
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
    this.messenger.emit('signal', { call: id, member: 0, data })
  }

  // ------------------------------------------------------------------ группа: сторона участника

  // Собеседник хочет собрать группу из нашего разговора. Если мы спросили его о том же, организатором станет
  // тот, у кого ключ устройства меньше: обе стороны решат одинаково
  _onHost(link, id) {
    const call = this.call
    // Мы могли уже согласиться, а ответ пропал вместе со связью: тогда нас спросят снова
    const ours = call !== null && call.id === id && call.stage === 'active' && call.device === link.device
    const ok = ours && (this.asking === null || link.device < this.messenger.deviceKey)
    link.send({ type: 'hosted', call: id, ok })
    if (!ok || call.people !== null) return
    call.people = []
    this._changed()
  }

  _onHosted(link, id, ok) {
    if (this.asking !== null && this.asking.call.id === id && this.asking.call.device === link.device) this.asking.done(ok)
  }

  // Список людей от организатора. Нас в этом звонке уже нет (приложение закрыли и открыли снова), а он
  // считает, что есть, — говорим ему
  _onGroup(link, id, people) {
    const call = this.call
    if (call === null || call.id !== id || call.stage !== 'active' || call.device !== link.device) {
      link.send({ type: 'end', call: id, reason: 'lost' })
      return
    }
    if (call.people === null) return
    call.people = peopleFrom(people)
    this._changed()
  }

  // Групповой звонок идёт без нас, и войти в него можно
  _onGoing(link, id, quiet) {
    if (!this._allowed(link) || (this.call !== null && this.call.id === id)) return
    this._remember(link.chat, { id, device: link.device, quiet })
  }

  _remember(chat, going) {
    this.going.set(chat, going)
    this._tellWindow()
  }

  _forget(chat) {
    if (this.going.delete(chat)) this._tellWindow()
  }

  _tellWindow() {
    this.messenger.emit('going', this.underway())
  }

  _onEnd(link, id, reason, over) {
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
    if (call.stage === 'incoming') this._finish(call, ['elsewhere', 'declined'].includes(reason) ? 'elsewhere' : 'missed', over)
    else this._finish(call, ['elsewhere', 'failed', 'lost', 'removed', 'full'].includes(reason) ? reason : 'hangup', over)
  }

  // ------------------------------------------------------------------ отправка

  // По одному соединению устройство зовём один раз, хотя каналов на нём может быть несколько
  _ring(call, link) {
    const hosting = this.call instanceof Group && this.call.legs.includes(call)
    if ((this.call !== call && !hosting) || !waiting(call) || !this._allowed(link)) return
    if (hosting && !link.group) return
    const same = (other) => other.connection === link.connection && other.device === link.device
    if (this._peers(call.chat).some((other) => same(other) && other.rung === call.id)) return
    link.rung = call.id
    link.send({ type: 'ring', call: call.id, video: call.video, ...(hosting ? { group: this.call.people(), turn: call.turn } : {}) })
  }

  // Устройству, с которым идёт звонок. Если связи с ним сейчас нет, сообщение дождётся её.
  // latest — важно только последнее такое сообщение (список людей, кто сейчас говорит): прежние не копим
  _tell(call, message, latest = false) {
    const link = this._route(call)
    if (link !== null) return link.send(message)
    if (latest) call.outbox = call.outbox.filter((one) => !one.latest || one.message.type !== message.type)
    if (call.outbox.length < MAX_OUTBOX) call.outbox.push({ message, latest })
  }

  _flush(call) {
    for (const { message } of call.outbox.splice(0)) this._tell(call, message)
  }

  // Звонок окончен для всех устройств собеседника, кроме except. over — и вернуться в него нельзя
  _tellAll(call, reason, except = null, over = false) {
    for (const link of this._peers(call.chat)) {
      if (link.device !== except) link.send({ type: 'end', call: call.id, reason, ...(over ? { over } : {}) })
    }
  }

  // ------------------------------------------------------------------ ход звонка

  _begin({ id, chat, outgoing, video, stage, device, people = null, turn = 0 }) {
    this.call = { id, chat, outgoing, video, stage, device, people, turn, at: Date.now(), outbox: [], timer: null, grace: null }
    return this.call
  }

  _clear(call) {
    clearTimeout(call.timer)
    clearTimeout(call.grace)
  }

  _finish(call, reason, over = true) {
    if (this.call !== call) return
    this._clear(call)
    this.call = null
    call.stage = 'ended'
    if (this.asking !== null) this.asking.done(false)
    this.messenger.emit('call', this._view(call, reason))
    // Группа живёт и без нас: запоминаем дорогу назад, если организатор на связи
    if (call.people && !over && reason !== 'elsewhere' && this._route(call) !== null) {
      this._remember(call.chat, { id: call.id, device: call.device, quiet: reason === 'hangup' || reason === 'declined' })
    }
  }

  _changed() {
    this.messenger.emit('call', this._view(this.call))
  }

  // Что окно знает о звонке
  _view(call, reason = null) {
    const hosting = call instanceof Group
    const link = hosting || call.device === null ? null : this._route(call)
    return {
      id: call.id,
      // Чат, в котором звонят. У группы, которую собрали мы, его нет: чаты стоят у каждого участника
      chatId: call.chat === null ? null : call.chat.id,
      outgoing: call.outgoing,
      // Звонок начат с видео. Камеру каждый включает сам, в любом звонке вдвоём; это только то, как позвонили
      video: call.video,
      stage: call.stage,
      reason,
      at: call.at,
      // Можно ли сделать из разговора группу: собеседник должен уметь групповые звонки
      canGroup: link !== null && link.group,
      // Группа: мы ли её собрали и кто в ней. null — говорим вдвоём
      group: hosting ? { host: true, members: call.members() } : call.people === null ? null : { host: false, members: this._members(call) }
    }
  }

  // Люди группового звонка, как их видит участник. Знакомых узнаём по метке: у них есть свой чат
  _members(call) {
    const { messenger } = this
    const own = personTag(call.id, messenger.identity)
    const chats = new Map(messenger.twosomes.filter((chat) => chat.peer !== null).map((chat) => [personTag(call.id, chat.peer), chat.id]))
    return call.people.map((one) => ({ ...one, me: one.tag === own, chatId: chats.get(one.tag) || null, reason: null, session: 0 }))
  }

  // Нынешний звонок или null
  state() {
    return this.call === null ? null : this._view(this.call)
  }

  // Групповые звонки, которые идут без нас: [{ call, chatId, quiet }]
  underway() {
    return [...this.going].map(([chat, { id, quiet }]) => ({ call: id, chatId: chat.id, quiet }))
  }

  // Кого из собеседников можно позвать в группу прямо сейчас: online — на связи; outdated — на связи,
  // но со старой сборкой; offline — не в сети. Чатов, где звонить нельзя вовсе, в списке нет
  reach() {
    const out = []
    for (const chat of this.messenger.twosomes) {
      if (chat.peer === null || this._refusal(chat) !== null) continue
      const links = this._peers(chat).filter((link) => this._allowed(link))
      out.push({ chatId: chat.id, state: links.length === 0 ? 'offline' : links.some((link) => link.group) ? 'online' : 'outdated' })
    }
    return out
  }

  // Позвонить собеседнику этого чата, голосом или с видео
  start(chatId, video = false) {
    const chat = this.messenger._twosome(chatId)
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
    return this._view(call)
  }

  // Собрать групповой звонок или добавить людей в тот, что идёт. Разговор вдвоём при этом становится группой
  async gather(chatIds) {
    const chats = [...new Set(chatIds.map((id) => this.messenger._twosome(id)))]
    if (chats.length === 0) throw new Error('Выберите, кого позвать')
    for (const chat of chats) {
      const refusal = this._refusal(chat)
      if (refusal !== null) throw new Error(refusal)
    }
    const now = this.call
    if (now === null) {
      const group = new Group(this, { id: hex(crypto.randomBytes(16)), aloneTime: this.aloneTime })
      this.call = group
      this._gatherInto(group, chats)
      return this._view(group)
    }
    if (now instanceof Group) {
      now.add(chats)
      return this._view(now)
    }
    if (now.people !== null) throw new Error('Добавлять людей может только тот, кто собрал звонок')
    if (now.stage !== 'active') throw new Error('Сначала завершите текущий звонок')

    const others = chats.filter((chat) => chat !== now.chat)
    if (others.length === 0) throw new Error('Этот человек уже в звонке')
    if (others.length + 2 > MAX_PEOPLE) throw new Error('В групповом звонке может быть не больше ' + MAX_PEOPLE + ' человек вместе с вами')
    await this._ask(now)
    const group = new Group(this, { id: now.id, at: now.at, aloneTime: this.aloneTime })
    group.adopt(now)
    this.call = group
    group.add(others)
    return this._view(group)
  }

  // Не вышло позвать никого — звонка не было
  _gatherInto(group, chats) {
    try {
      group.add(chats)
    } catch (err) {
      this.call = null
      throw err
    }
  }

  // Спрашивает собеседника, можно ли собрать группу из нашего разговора
  async _ask(call) {
    const link = this._route(call)
    if (link === null) throw new Error('Сейчас нет связи с собеседником. Попробуйте ещё раз')
    if (!link.group) throw new Error('У собеседника старая версия Kot: групповых звонков она не умеет')
    if (this.asking !== null) throw new Error('Группа уже собирается')
    const ok = await new Promise((resolve) => {
      const timer = setTimeout(() => this.asking.done(null), HOST_WAIT)
      const done = (answer) => {
        clearTimeout(timer)
        this.asking = null
        resolve(answer)
      }
      this.asking = { call, done }
      link.send({ type: 'host', call: call.id })
    })
    if (this.call !== call) throw new Error('Звонок уже окончен')
    if (ok === null) throw new Error('Собеседник не ответил. Попробуйте ещё раз')
    if (!ok) throw new Error('Собеседник сам собирает группу: людей добавит он')
  }

  // Войти в групповой звонок, который идёт без нас
  join(id) {
    const found = [...this.going].find(([, going]) => going.id === id)
    if (found === undefined) throw new Error('Этот звонок уже окончен')
    if (this.call !== null) throw new Error('Сначала завершите текущий звонок')
    const [chat, { device }] = found
    const refusal = this._refusal(chat)
    if (refusal !== null) throw new Error(refusal)
    this.going.delete(chat)
    const call = this._begin({ id, chat, outgoing: false, video: false, stage: 'active', device, people: [] })
    this._tell(call, { type: 'accept', call: id })
    this._tellWindow()
    this._changed()
    return this._view(call)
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
    return this._view(call)
  }

  // Отказаться, отменить или положить трубку — смотря на каком шаге звонок.
  // reason важен только во время разговора: failed и lost сообщает окно, когда звук не идёт.
  // member — участник группы, которую собрали мы: кончается только его разговор. removed — мы его убрали
  end(id, reason = 'hangup', member = null) {
    const call = this.call
    if (call === null || call.id !== id) return
    if (call instanceof Group) {
      if (member !== null) return call.release(member, ['failed', 'lost', 'removed'].includes(reason) ? reason : 'hangup')
      call.finish()
      this._finish(call, reason === 'nobody' ? 'nobody' : waiting(call) ? 'cancelled' : 'hangup')
      return
    }
    if (waiting(call)) {
      this._tellAll(call, 'cancelled')
      this._finish(call, 'cancelled')
      return
    }
    let why = ['failed', 'lost'].includes(reason) ? reason : 'hangup'
    if (call.stage === 'incoming') {
      this.refused = id + call.turn
      why = 'declined'
    }
    this._tell(call, { type: 'end', call: id, reason: why })
    this._finish(call, why, false)
  }

  // Сообщение окна окну собеседника. member — кому, если группу собрали мы; latest — см. _tell
  signal(id, data, member = 0, latest = false) {
    const call = this.call
    if (call === null || call.id !== id || call.stage !== 'active') return
    const message = { type: 'signal', call: id, data }
    if (data === null || typeof data !== 'object' || JSON.stringify(message).length > MAX_MESSAGE) {
      throw new Error('Неверное сообщение звонка')
    }
    if (call instanceof Group) return call.signal(member, message, latest)
    this._tell(call, message, latest)
  }

  // Состав устройств чата изменился. Отозванному устройству, своему или чужому, разговор обрывается.
  // Устройство, принятое в чат во время звонка, тоже звонит
  recheck(chat) {
    for (const link of this._peers(chat)) if (link.held !== null) this._onRing(link, link.held)
    if (chat.revoked !== null) this._forget(chat)
    const call = this.call
    if (call instanceof Group) return call.recheck(chat)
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
