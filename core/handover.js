// Канал, по которому отдают ключи новых баз, когда ключ сменили. Таких каналов два вида:
//   kot/devices  между своими устройствами: ключи личной базы (core/keyring.js)
//   kot/chats    между устройствами собеседников: ключи чата (core/conversation.js)
// Третий, kot/guests, — между хозяином приглашения в Kot и его гостем (core/guests.js). Общей базы у них ещё нет,
// и вместо её ключа там секрет приглашения.
// Что говорить и чему верить, решают они; здесь только сам канал и ответ на вопрос «кто на другом конце».
//
// Почему не записью в прежней базе. Её читает и отозванное устройство, а прежние сборки такой записи
// не знают: вид базы у разных сборок разошёлся бы, и устройство, обновившееся позже, застряло бы в нём.
//
// Канал устроен как звонок (core/calls.js): отдельный протокол Protomux на том же соединении Hyperswarm.
//   - Номер канала выводится из ключа базы и отпечатка соединения. Посторонний по номеру
//     не узнает, чьё это устройство, и не проверит, есть ли у нас такая база.
//   - Первым сообщением сторона подписывает ключом устройства отпечаток этого соединения и предъявляет
//     справку. Подпись не годится ни для другого соединения, ни в обратную сторону.
//   - Ключи идут по соединению, зашифрованному между этими двумя устройствами.
// Каналов на соединении столько, сколько у сторон общих баз, прежних и нынешней: отставшее устройство
// знает только прежнюю.
//
// Сообщения, строки JSON:
//   { type: 'hello', proof, groups, rooms, bases } кто на этом конце; groups — сборка знает о группах (с 0.8.0),
//                                                  rooms — умеет звонок из группы (с 0.9.0, core/room.js),
//                                                  bases — базы групп какого вида она читает (с 0.22.0: 2,
//                                                  раньше об этом не говорили: 1)
// дальше у своих устройств:
//   { type: 'keys', key, encryptionKey, gone }     в какой личной базе работаем мы и кто в ней отозван:
//                                                  gone — [{ device, keep, name }]
//   { type: 'gone' }                               вы отозваны
//   { type: 'group', … }                           что известно о группе (core/groups.js)
// у собеседников и у участников группы:
//   { type: 'keys', bases }                        базы чата: [{ key, encryptionKey }]
//   { type: 'got', logs }                          до какой записи каждого вашего журнала мы дошли: { журнал: число }
//   { type: 'read', marks }                        что из написанного вами здесь прочитано (с 0.22.0, core/reads.js)
//   invite, uninvite, answer, group                приглашение в группу (core/groups.js)
// у всех (с 0.16.0, core/profiles.js):
//   profile или me, avatar-get, avatar             профиль человека и картинка его аватарки
// Сообщений, которых сборка не знает, она не замечает.
const Protomux = require('protomux')
const c = require('compact-encoding')
const crypto = require('hypercore-crypto')
const IdentityKey = require('keet-identity-key')
const b4a = require('b4a')
const { verifyProof, proofChain, hex, unhex } = require('./base')
const { VERSION } = require('./groupbase')

// Пока устройство не представилось, больше этого не принимаем: список отозванных растёт на сотню-другую байтов
// с каждым устройством, а приветствие и того меньше
const MAX_HELLO = 256 * 1024
// От представившегося — до 4 МБ: столько занимает аватарка в 2 МБ, записанная base64 (core/profiles.js)
const MAX_MESSAGE = 4 * 1024 * 1024
// Не разобранное держим до случая: устройство ещё не признано или чат не открылся. Столько тем с одного канала
// и не больше такого размера каждая: иначе чужое устройство заняло бы этим всю память
const MAX_TOPICS = 1000
const MAX_KEPT = 256 * 1024
const MAX_INBOX = 4 * 1024 * 1024

// Что подписывает сторона, представляясь. initiator — она ли открывала соединение
const helloData = (ns, link, initiator) =>
  b4a.concat([ns, unhex(link.key), link.connection.handshakeHash, b4a.from([initiator ? 1 : 0])])

// Канал по одной базе на одном соединении
class Link {
  constructor(connection, key) {
    this.connection = connection
    this.key = key
    this.channel = null
    // Кто представился: личность, ключ устройства и через кого оно подключено; null — ещё никто
    this.identity = null
    this.device = null
    this.chain = null
    this.said = new Map() // что мы сказали сюда последним: предмет разговора -> сообщение
    this.groups = false // знает ли сборка на том конце о группах
    this.rooms = false // умеет ли она звонок из группы
    this.bases = 1 // базы групп какого вида она читает (VERSION в core/groupbase.js)
    this.inbox = new Map() // что сказали о группах и что ещё не разобрано: предмет -> сообщение
    this.size = 0 // сколько знаков в сообщении, которое разбирается сейчас
    this.load = new Map() // сколько знаков в том, что лежит в inbox: предмет -> число
    this.profileLater = null // профиль, сказанный до того, как устройство признали (core/profiles.js)
    this.got = null // до каких записей наших журналов там дошли
    this.read = null // что из написанного нами там прочитали
    this.offer = null // в какой базе работают там: последнее, что нам сказали
    this.gone = false // нам сказали, что это устройство отозвано
    this.judged = '' // какую пару баз, их и нашу, мы уже сравнили
  }

  // Одно и то же дважды не говорим: проходов много, а новости редки. topic — о чём речь: сообщения о разном
  // друг друга не заменяют
  say(message, topic = '') {
    const text = JSON.stringify(message)
    if (text === this.said.get(topic)) return
    this.said.set(topic, text)
    this.channel.messages[0].send(text)
  }

  // Отложить сказанное о группе. Новое о том же предмете заменяет прежнее; лишнее не берём
  keep(topic, message) {
    for (const old of this.load.keys()) if (!this.inbox.has(old)) this.load.delete(old)
    if (!this.inbox.has(topic) && this.inbox.size >= MAX_TOPICS) return
    let total = this.size
    for (const [old, size] of this.load) if (old !== topic) total += size
    if (total > MAX_INBOX) return
    this.load.set(topic, this.size)
    this.inbox.set(topic, message)
  }

  // Можно ли отложить до признания устройства то, что разбирается сейчас
  get keeps() {
    return this.size <= MAX_KEPT
  }
}

class Handover {
  // protocol   вид канала: 'kot/devices' или 'kot/chats'
  // device     { keyPair, proof } этого устройства
  // accept     (identity, link) => нужна ли нам эта личность на другом конце
  // first      (key) => представляемся ли мы, не дожидаясь, кто на том конце. Иначе — только тому, кого приняли
  // keys       () => ключи баз, которые это устройство знает (hex)
  // onmeet     (link) => устройство представилось
  // onmessage  (link, message) => оно что-то сказало
  // onleave    (link) => канал к представившемуся устройству закрылся
  // onproof    (connection) => на том конце знают ключ одной из наших баз: прислали приветствие, подписанное по нему.
  //            Примут ли самого собеседника (accept), не важно
  // onfault    (err) => сказанное там разобрать не удалось
  constructor({ protocol, device, accept, first = () => true, keys, onmeet, onmessage, onleave = () => {}, onproof = () => {}, onfault = () => {} }) {
    this.protocol = protocol
    const [channel, hello] = crypto.namespace(protocol, 2)
    this.ns = { channel, hello }
    this.device = device
    this.accept = accept
    this.first = first
    this.keys = keys
    this.onmeet = onmeet
    this.onmessage = onmessage
    this.onleave = onleave
    this.onproof = onproof
    this.onfault = onfault
    this.connections = new Map() // соединение -> ключи баз, по которым канал на нём уже ждёт
    this.links = new Set()
    this.closed = false
  }

  addConnection(connection) {
    this.connections.set(connection, new Set())
    connection.on('close', () => this.connections.delete(connection))
    this.refresh()
  }

  // Список баз изменился: открываем каналы и по новым
  refresh() {
    for (const [connection, listening] of this.connections) {
      for (const key of this.keys()) {
        if (listening.has(key)) continue
        listening.add(key)
        this._listen(connection, key)
      }
    }
  }

  // Базы на этом устройстве больше нет: каналы по ней закрываются. Откроем её снова — откроются заново, и обе
  // стороны скажут друг другу всё с начала
  drop(key) {
    for (const [connection, listening] of this.connections) {
      if (listening.delete(key)) Protomux.from(connection).unpair({ protocol: this.protocol, id: this._id(connection, key) })
    }
    for (const link of [...this.links]) if (link.key === key) link.channel.close()
  }

  _id(connection, key) {
    return crypto.hash([this.ns.channel, connection.handshakeHash, unhex(key)])
  }

  // Канал открывают обе стороны. Если другая этой базы не знает, она откажет
  _listen(connection, key) {
    const mux = Protomux.from(connection)
    const id = this._id(connection, key)
    const open = () => this._open(connection, key, mux, id)
    mux.pair({ protocol: this.protocol, id }, open)
    open()
  }

  _open(connection, key, mux, id) {
    if (this.closed) return
    const link = new Link(connection, key)
    link.channel = mux.createChannel({
      protocol: this.protocol,
      id,
      messages: [{ encoding: c.string, onmessage: (text) => this._receive(link, text) }],
      onopen: () => {
        // Что канал открылся, ещё ничего не доказывает: его имя мы назвали первыми, и повторить его может кто угодно.
        // Ключ базы тот конец знает, только если подписал по нему приветствие (_hello)
        if (this.first(key)) this._introduce(link)
      },
      onclose: () => {
        this.links.delete(link)
        if (link.device !== null && !this.closed) this.onleave(link)
      }
    })
    if (link.channel === null) return // такой канал уже открыт
    this.links.add(link)
    link.channel.open()
  }

  _introduce(link) {
    const { keyPair, proof } = this.device
    const signed = IdentityKey.attestData(helloData(this.ns.hello, link, link.connection.isInitiator), keyPair, proof)
    link.say({ type: 'hello', proof: hex(signed), groups: true, rooms: true, bases: VERSION })
  }

  _receive(link, text) {
    if (this.closed || text.length > (link.device === null ? MAX_HELLO : MAX_MESSAGE)) return
    let m = null
    try {
      m = JSON.parse(text)
    } catch {
      return
    }
    if (m === null || typeof m !== 'object' || typeof m.type !== 'string') return
    link.size = text.length
    // Ошибка в разборе чужого сообщения уронила бы всю программу: канал зовёт нас прямо из чтения сети
    try {
      if (link.device !== null) this.onmessage(link, m)
      else if (m.type === 'hello') this._hello(link, m)
    } catch (err) {
      this.onfault(err)
    }
  }

  _hello(link, m) {
    const who = verifyProof(m.proof, helloData(this.ns.hello, link, !link.connection.isInitiator))
    if (who === null || who.device === hex(this.device.keyPair.publicKey)) {
      link.channel.close()
      return
    }
    // Подпись по ключу базы и по этому соединению: ни подделать, ни повторить её без ключа нельзя
    this.onproof(link.connection)
    if (!this.accept(who.identity, link)) {
      link.channel.close()
      return
    }
    if (!this.first(link.key)) this._introduce(link)
    link.identity = who.identity
    link.device = who.device
    link.chain = proofChain(m.proof)
    link.groups = m.groups === true
    link.rooms = m.rooms === true
    link.bases = Number.isSafeInteger(m.bases) && m.bases > 0 ? m.bases : 1
    this.onmeet(link)
  }

  // Каналы к устройствам, которые представились
  met() {
    return [...this.links].filter((link) => link.device !== null)
  }

  close() {
    this.closed = true
  }
}

module.exports = { Handover }
