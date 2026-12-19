// Связь движка Bare с приложением Android: поток байтов, в нём строки, по одной на сообщение.
// Байты приходят кусками как попало, поэтому хвост без конца строки ждёт следующего куска.
const b4a = require('b4a')

const NEWLINE = 10

class Lines {
  // stream      двусторонний поток (Bare.IPC)
  // onmessage   пришло сообщение
  constructor(stream, onmessage) {
    this.stream = stream
    this.parts = []
    stream.on('data', (data) => {
      let from = 0
      for (let i = data.indexOf(NEWLINE); i !== -1; i = data.indexOf(NEWLINE, from)) {
        this.parts.push(data.subarray(from, i))
        const line = b4a.toString(this.parts.length === 1 ? this.parts[0] : b4a.concat(this.parts), 'utf8')
        this.parts = []
        from = i + 1
        if (line !== '') onmessage(JSON.parse(line))
      }
      // Кусок может лежать в памяти, которую поток использует снова: хвост копируем
      if (from < data.byteLength) this.parts.push(b4a.from(data.subarray(from)))
    })
  }

  // head — что это за сообщение и чей ответ (phone/main.js), body — сами данные
  send(head, body) {
    this.stream.write(b4a.from(head + (body === undefined ? '' : ' ' + JSON.stringify(body)) + '\n', 'utf8'))
  }
}

module.exports = { Lines }
