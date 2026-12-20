// Kot на телефоне без телефона: настоящий phone/host.js, а вместо приложения Android — подставная система.
// Нужен проверке phone и проверке в эмуляторе (scripts/androidtest.js): там это собеседник телефона
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const { Host } = require('../phone/host')

// Телефон: папка данных и подставная система. flip — так «шифрует» подставное хранилище ключей
const flip = (bytes) => b4a.from(bytes.map((byte) => byte ^ 0x5a))
function phone(dir, options) {
  const events = []
  // notices: что сейчас показано уведомлениями. picked: выбранные файлы по ярлыкам. shown: что отдано другим
  // программам. Папка dir/../<имя>-outside — «Загрузки» и галерея
  const outside = dir + '-outside'
  const system = { clip: '', secretClip: false, notices: new Map(), picked: new Map(), shown: [], outside, full: false }
  const pending = new Map()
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
    'notice.clear': () => system.notices.clear(),
    'file.open': ({ ticket }) => {
      const file = system.picked.get(ticket)
      if (file === undefined) throw new Error('Файл больше не выбран: выберите его ещё раз')
      return { fd: fs.openSync(file, 'r'), size: fs.statSync(file).size, name: path.basename(file), mime: 'text/plain' }
    },
    'file.forget': ({ ticket }) => void system.picked.delete(ticket),
    'file.create': ({ where, name }) => {
      const folder = path.join(outside, where, 'Kot')
      fs.mkdirSync(folder, { recursive: true })
      const uri = 'content://' + pending.size
      pending.set(uri, path.join(folder, name))
      // full — на телефоне кончилось место: писать в такой файл нельзя
      if (system.full) fs.writeFileSync(path.join(folder, name), '')
      return { fd: fs.openSync(path.join(folder, name), system.full ? 'r' : 'w'), uri }
    },
    'file.finish': ({ uri, ok }) => {
      const file = pending.get(uri)
      if (!ok) fs.rmSync(file)
      return ok ? path.basename(file) : null
    },
    'file.show': (params) => void system.shown.push(params)
  }
  const host = new Host({
    dir,
    cache: dir + '-cache',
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
