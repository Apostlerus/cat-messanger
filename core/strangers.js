// Соединения с теми, кто ещё не показал, что знает нас.
//
// Темы, по которым устройства находят друг друга, видны узлам DHT, а тема выпусков есть в каждой копии Kot. Поэтому
// подключиться к нам или дождаться, пока подключимся мы, может и посторонний. Прочесть он ничего не прочтёт, но
// Corestore и protomux-wakeup сразу называют другой стороне все журналы, какие у нас есть. По их именам видно, у кого
// с кем общие чаты.
//
// Поэтому до знакомства хранилище на соединении молчит. Знакомство — приветствие по каналу kot/chats или kot/devices
// (core/handover.js), подписанное по ключу базы и по этому соединению: без ключа его не подделать и не повторить.
// Открытого канала мало: его имя мы называем первыми, и тот конец может просто назвать его в ответ.
// Постороннему видно лишь, сколько таких каналов мы предложили.
//
// Сборки до 0.24.2 свои журналы называют сразу, не дожидаясь знакомства. Отказать им нельзя: второй раз они не
// спросят. Поэтому их вопросы ждут знакомства, но не дольше WAIT.
const Hypercore = require('hypercore')
const Protomux = require('protomux')

const WAIT = 5000
// Протоколы, которые называют журналы
const CORES = 'hypercore/alpha'
const WAKEUP = 'wakeup'

class Strangers {
  constructor() {
    this.waiting = new Map() // соединение -> ответить ждущим вопросам
  }

  has(connection) {
    return this.waiting.has(connection)
  }

  add(connection) {
    Hypercore.createProtocolStream(connection)
    let answer = null
    const known = new Promise((resolve) => (answer = resolve))
    this.waiting.set(connection, answer)
    connection.on('close', () => this._settle(connection, null))
    // Пока вопрос ждёт, Protomux копит и всё, что отправляем мы: поэтому ждать долго нельзя
    const ask = (protocol, kind) =>
      Protomux.from(connection).pair({ protocol }, async (id) => {
        let timer = null
        const late = new Promise((resolve) => (timer = setTimeout(resolve, WAIT, null)))
        const open = await Promise.race([known, late])
        clearTimeout(timer)
        if (open !== null) await open[kind](id)
      })
    ask(CORES, 'core')
    ask(WAKEUP, 'wakeup')
  }

  // На том конце знают ключ одной из наших баз. Отвечает, новость ли это
  meet(connection, { store, wakeup }) {
    if (!this.waiting.has(connection)) return false
    const mux = Protomux.from(connection)
    wakeup.addStream(store.replicate(connection))
    // То же, что сделали бы они сами, спроси их сейчас: для журналов, которые на диске есть, но не открыты
    this._settle(connection, { core: (id) => store._attachMaybe(mux, id), wakeup: (id) => wakeup._onpair(id, mux) })
    return true
  }

  _settle(connection, answers) {
    const answer = this.waiting.get(connection)
    this.waiting.delete(connection)
    if (answer !== undefined) answer(answers)
  }
}

module.exports = { Strangers }
