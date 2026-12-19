// Kot на телефоне без телефона: настоящий phone/host.js, а вместо приложения Android — подставная система.
// Нужен проверке phone и проверке в эмуляторе (scripts/androidtest.js): там это собеседник телефона
const b4a = require('b4a')
const { Host } = require('../phone/host')

// Телефон: папка данных и подставная система. flip — так «шифрует» подставное хранилище ключей
const flip = (bytes) => b4a.from(bytes.map((byte) => byte ^ 0x5a))
function phone(dir, options) {
  const events = []
  // notices: что сейчас показано уведомлениями
  const system = { clip: '', secretClip: false, notices: new Map() }
  const answers = {
    seal: ({ text }) => b4a.toString(flip(b4a.from(text)), 'base64'),
    open: ({ data }) => b4a.toString(flip(b4a.from(data, 'base64'))),
    'clipboard.read': () => system.clip,
    'clipboard.write': ({ text, secret }) => {
      system.clip = text
      system.secretClip = secret === true
    },
    'clipboard.clear': () => {
      system.clip = ''
    },
    'notice.show': ({ tag, ...notice }) => void system.notices.set(tag, notice),
    'notice.hide': ({ tag }) => void system.notices.delete(tag),
    'notice.clear': () => system.notices.clear()
  }
  const host = new Host({
    dir,
    version: '0.0.0',
    deviceName: 'Телефон',
    log: () => {},
    ask: async (what, params) => answers[what](params),
    emit: (event) => events.push(event),
    ...options
  })
  return { host, events, system, ask: (channel, method, params) => host.window(channel, method, params) }
}

module.exports = { flip, phone }
