// Kot на телефоне без телефона: настоящий phone/host.js, а вместо приложения Android — подставная система.
// Нужен проверке phone и проверке в эмуляторе (scripts/androidtest.js): там это собеседник телефона
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const { Host } = require('../phone/host')

// Телефон: папка данных и подставная система. flip — так «шифрует» подставное хранилище ключей
const flip = (bytes) => b4a.from(bytes.map((byte) => byte ^ 0x5a))
// left: уведомления, которые остались на экране от прошлого запуска
function phone(dir, { left = [], ...options }) {
  const events = []
  // notices: что сейчас показано уведомлениями. picked: выбранные файлы по ярлыкам. shown: что отдано другим
  // программам. Папка dir/../<имя>-outside — «Загрузки» и галерея
  const outside = dir + '-outside'
  // paid: телефон в мобильной сети. allowed: Kot разрешено ставить приложения, settings: сколько раз открывали настройки,
  // где это разрешают. installed: какие APK отданы системе. refuses: такой APK телефон не примет
  // web: что отвечает сеть по адресам, sites: по каким адресам за ней ходили
  // alarm: на какое время поставлен будильник. kept: о каких напоминаниях велено помнить, что уже звонили. blind: Kot не на экране, и буфер обмена ему не прочесть
  const system = { clip: '', clipPicture: null, secretClip: false, blind: false, notices: new Map(left), alarm: null, kept: null, picked: new Map(), shown: [], outside, full: false, paid: false, allowed: true, settings: 0, installed: [], refuses: null, web: {}, sites: [] }
  const pending = new Map()
  // Звонок: подставные соединения договариваются теми же сообщениями, что и настоящие (CallLine.kt), только звука
  // в них нет. deaf — разрешения на микрофон нет, blindfold — камера не включается, walled — прямого пути нет.
  // shown — что система сейчас показывает о звонке, sounds — какие мелодии и гудки были
  const media = { open: false, camera: false, hosting: false, muted: false, lines: new Map(), stage: null, shown: null, sounds: [], deaf: false, blindfold: false, walled: false }
  system.media = media
  const news = (message) => setTimeout(() => host.media(message), 1)
  const picture = (line, one) => news({ line, signal: { type: 'camera', on: one.from !== null, ...(one.screen && { screen: true }) } })
  const agree = (line, one) => {
    one.agreed = true
    news({ line, video: true })
    if (!media.walled) news({ line, state: 'talking' })
    if (one.from !== null) picture(line, one)
  }
  const film = () => {
    if (media.blindfold) throw new Error('Камера не включается')
    media.camera = true
    return { front: true }
  }
  const answers = {
    'call.open': ({ video }) => {
      if (media.deaf) throw new Error('Kot не разрешён микрофон')
      Object.assign(media, { open: true, muted: false })
      return video ? film() : { front: true }
    },
    'call.close': () => void Object.assign(media, { open: false, camera: false }),
    'call.line': ({ line, offer, group, video }) => {
      media.lines.set(line, { group, from: video ? 'own' : null, screen: false, agreed: false })
      if (offer) news({ line, signal: { type: 'offer', sdp: 'предложение' } })
    },
    'call.take': ({ line, data }) => {
      const one = media.lines.get(line)
      if (one === undefined) return
      if (data.type === 'offer') news({ line, signal: { type: 'answer', sdp: 'ответ' } })
      if (data.type === 'offer' || data.type === 'answer') agree(line, one)
      if (data.type === 'camera') news({ line, picture: data.on, screen: data.screen === true })
    },
    'call.send': ({ line, from, screen }) => {
      const one = media.lines.get(line)
      Object.assign(one, { from, screen })
      if (one.agreed) picture(line, one)
    },
    'call.limit': ({ line }) => void (media.lines.get(line).group = true),
    'call.host': ({ on }) => void (media.hosting = on),
    'call.stage': ({ line }) => void (media.stage = line),
    'call.drop': ({ line }) => {
      media.lines.delete(line)
      if (media.stage === line) media.stage = null
    },
    'call.mute': ({ on }) => void (media.muted = on),
    'call.camera': ({ on }) => (on ? film() : void (media.camera = false)),
    'call.flip': () => news({ camera: { front: false } }),
    'call.route': ({ to }) => news({ route: to, routes: ['ear', 'speaker'] }),
    'call.show': (about) => {
      media.shown = about.stage === null ? null : about
      media.sounds.push(about.stage)
    },
    'web.page': ({ url }) => {
      system.sites.push(url)
      if (system.web[url] === undefined) throw new Error('Страница не открылась')
      return { url, mime: 'text/html', html: system.web[url] }
    },
    'web.picture': ({ url }) => {
      system.sites.push(url)
      return system.web[url] ?? null
    },
    seal: ({ text }) => b4a.toString(flip(b4a.from(text)), 'base64'),
    open: ({ data }) => b4a.toString(flip(b4a.from(data, 'base64'))),
    'clipboard.read': () => (system.blind || system.clip === '' ? null : system.clip),
    'clipboard.write': ({ text, secret }) => {
      system.clip = text
      system.secretClip = secret === true
    },
    'clipboard.picture': ({ path }) => void (system.clipPicture = path),
    'clipboard.clear': () => {
      system.clip = ''
    },
    'notice.show': ({ tag, ...notice }) => void system.notices.set(tag, notice),
    'notice.hide': ({ tag }) => void system.notices.delete(tag),
    'notice.clear': () => system.notices.clear(),
    'notice.keep': ({ tags }) => {
      system.kept = tags
      for (const [tag, { kind }] of [...system.notices]) if (kind === 'reminder' && !tags.includes(tag)) system.notices.delete(tag)
    },
    'alarm.set': ({ at }) => {
      system.alarm = at
    },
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
    'file.show': (params) => void system.shown.push(params),
    'update.metered': () => system.paid,
    'update.fit': ({ path: file }) => system.refuses === null || !fs.readFileSync(file).equals(fs.readFileSync(system.refuses)),
    'update.allowed': () => system.allowed,
    'update.allow': () => void system.settings++,
    'update.install': ({ path: file, version }) => void system.installed.push({ version, bytes: fs.readFileSync(file) })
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
