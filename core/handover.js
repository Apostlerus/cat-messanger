// Канал между своими устройствами: по нему они отдают друг другу ключи новой личной базы,
// когда ключ сменили, а отозванному говорят, что оно отозвано. Что говорить и чему верить, решает
// core/keyring.js; здесь только сам канал и ответ на вопрос «кто на другом конце».
//
// Почему не записью в прежней базе. Её читает и отозванное устройство, а сборки до 0.4.0 такой записи
// не знают: вид базы у разных сборок разошёлся бы, и устройство, обновившееся позже, застряло бы в нём.
//
// Канал устроен как звонок (core/calls.js): отдельный протокол Protomux на том же соединении Hyperswarm.
//   - Номер канала выводится из ключа личной базы и отпечатка соединения. Посторонний по номеру
//     не узнает, чьё это устройство, и не проверит, есть ли у нас такая база.
//   - Первым сообщением сторона подписывает ключом устройства отпечаток этого соединения и предъявляет
//     справку. Подпись не годится ни для другого соединения, ни в обратную сторону.
//   - Ключи идут по соединению, зашифрованному между этими двумя устройствами.
// Каналов на соединении столько, сколько у сторон общих баз, прежних и нынешней: отставшее устройство
// знает только прежнюю.
//
// Сообщения, строки JSON:
//   { type: 'hello', proof }                       кто на этом конце
//   { type: 'keys', key, encryptionKey, gone }     в какой личной базе работаем мы и кто в ней отозван:
//                                                  gone — [{ device, keep, name }]
//   { type: 'gone' }                               вы отозваны
const Protomux = require('protomux')
const c = require('compact-encoding')
const crypto = require('hypercore-crypto')
const IdentityKey = require('keet-identity-key')
const b4a = require('b4a')
const { verifyProof, proofChain, hex, unhex } = require('./base')

const PROTOCOL = 'kot/devices'
const [NS_CHANNEL, NS_HELLO] = crypto.namespace(PROTOCOL, 2)
// Список отозванных растёт на сотню-другую байтов с каждым устройством; больше этого — не от нашего приложения
const MAX_MESSAGE = 256 * 1024

// Что подписывает сторона, представляясь. initiator — она ли открывала соединение
const helloData = (link, initiator) =>
  b4a.concat([NS_HELLO, unhex(link.key), link.connection.handshakeHash, b4a.from([initiator ? 1 : 0])])

// Канал по одной базе на одном соединении
class Link {
  constructor(connection, key) {
    this.connection = connection
    this.key = key
    this.channel = null
    // Кто представился: ключ устройства и через кого оно подключено; null — ещё никто
    this.device = null
    this.chain = null
    this.said = '' // что мы сказали сюда последним
    this.offer = null // в какой базе работают там: последнее, что нам сказали
    this.gone = false // нам сказали, что это устройство отозвано
    this.judged = '' // какую пару баз, их и нашу, мы уже сравнили
  }

  // Одно и то же дважды не говорим: проходов много, а новости редки
  say(message) {
    const text = JSON.stringify(message)
    if (text === this.said) return
    this.said = text
    this.channel.messages[0].send(text)
  }
}

class Handover {
  // device     { keyPair, proof } этого устройства
  // identity   своя личность (hex)
  // keys       () => ключи личных баз, которые это устройство знает (hex)
  // onmeet     (link) => своё устройство представилось
  // onmessage  (link, message) => оно что-то сказало
  constructor({ device, identity, keys, onmeet, onmessage }) {
    this.device = device
    this.identity = identity
    this.keys = keys
    this.onmeet = onmeet
    this.onmessage = onmessage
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

  // Канал открывают обе стороны. Если другая этой базы не знает, она откажет
  _listen(connection, key) {
    const mux = Protomux.from(connection)
    const id = crypto.hash([NS_CHANNEL, connection.handshakeHash, unhex(key)])
    const open = () => this._open(connection, key, mux, id)
    mux.pair({ protocol: PROTOCOL, id }, open)
    open()
  }

  _open(connection, key, mux, id) {
    if (this.closed) return
    const link = new Link(connection, key)
    link.channel = mux.createChannel({
      protocol: PROTOCOL,
      id,
      messages: [{ encoding: c.string, onmessage: (text) => this._receive(link, text) }],
      onopen: () => {
        const { keyPair, proof } = this.device
        const signed = IdentityKey.attestData(helloData(link, connection.isInitiator), keyPair, proof)
        link.say({ type: 'hello', proof: hex(signed) })
      },
      onclose: () => this.links.delete(link)
    })
    if (link.channel === null) return // такой канал уже открыт
    this.links.add(link)
    link.channel.open()
  }

  _receive(link, text) {
    if (this.closed || text.length > MAX_MESSAGE) return
    let m = null
    try {
      m = JSON.parse(text)
    } catch {
      return
    }
    if (m === null || typeof m !== 'object') return
    if (link.device !== null) return this.onmessage(link, m)
    if (m.type !== 'hello') return

    const who = verifyProof(m.proof, helloData(link, !link.connection.isInitiator))
    if (who === null || who.identity !== this.identity || who.device === hex(this.device.keyPair.publicKey)) {
      link.channel.close()
      return
    }
    link.device = who.device
    link.chain = proofChain(m.proof)
    this.onmeet(link)
  }

  // Каналы к своим устройствам, которые представились
  met() {
    return [...this.links].filter((link) => link.device !== null)
  }

  close() {
    this.closed = true
  }
}

module.exports = { Handover, PROTOCOL }
