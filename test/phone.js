// Проверка «Kot на телефоне без окна» (phone/): первый запуск, замок, стирание и то, что из этого видно окну.
//
// Телефона здесь нет: вместо приложения Android — подставная система. Она шифрует файлы по-своему, хранит буфер
// обмена и получает события окна. Разговор идёт строками через настоящую связь (phone/lines.js), кусками вразнобой,
// как их отдаёт движок. На самом Android то же проверяет scripts/androidtest.js.
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const createTestnet = require('hyperdht/testnet')
const h = require('./helpers')
const { Lines } = require('../phone/lines')
const { Notices } = require('../phone/notices')
const { flip, phone } = require('./fakephone')

// Поток, который отдаёт записанное другой стороне кусками по 7 байтов: строка почти всегда рвётся
function wire() {
  const listeners = []
  return {
    on: (name, fn) => listeners.push(fn),
    write(data) {
      for (let at = 0; at < data.byteLength; at += 7) for (const fn of listeners) fn(data.subarray(at, at + 7))
    }
  }
}

module.exports = async function (report) {
  const root = h.tmpRoot('phone')
  const testnet = await createTestnet(3)
  const options = { bootstrap: testnet.bootstrap }
  const folder = (name) => {
    const dir = path.join(root, name)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }
  const ok = (reply) => {
    if (!reply.ok) throw new Error(reply.error)
    return reply.result
  }

  report.step('1. Связь с приложением')
  const line = wire()
  const got = []
  const ends = new Lines(line, (message) => got.push(message))
  const texts = ['коротко', 'кот 🐈 и «ёлки»', 'x'.repeat(5000), 'две\nстроки']
  for (const text of texts) ends.stream.write(b4a.from(JSON.stringify({ text }) + '\n'))
  report.check('строки собираются из кусков: русский текст, смайлики и перевод строки целы', got.length === 4 && got.every((m, i) => m.text === texts[i]), got.length)
  const sent = []
  new Lines({ on: () => {}, write: (data) => sent.push(b4a.toString(data)) }, () => {}).send('r 7', { ok: true, result: 'да\nнет' })
  report.check('ответ уходит одной строкой: слово, номер, JSON', sent.length === 1 && sent[0] === 'r 7 {"ok":true,"result":"да\\nнет"}\n', sent[0])

  report.step('2. Первый запуск')
  const dir = folder('a')
  let a = phone(dir, options)
  await a.host.start()
  report.check('личности нет: окно предлагает выбор', ok(await a.ask('setup', 'state')).stage === 'choose')
  report.check('до личности ядро окну не отвечает', (await a.ask('request', 'profile')).ok === false)
  report.check('создана личность', ok(await a.ask('setup', 'create')).stage === 'ready')
  const address = ok(await a.ask('request', 'profile')).address
  report.check('устройство названо именем телефона', ok(await a.ask('request', 'devices.list')).devices[0].name === 'Телефон')
  const file = path.join(dir, 'identity.secret')
  report.check('секрет на диске зашифрован хранилищем ключей', !b4a.toString(fs.readFileSync(file), 'latin1').includes('identity') && b4a.toString(flip(fs.readFileSync(file))).length > 40)
  report.check('служебные команды окну недоступны', (await a.ask('request', 'secret.create')).ok === false && (await a.ask('request', 'saved.reveal', { id: 'x', pos: 0 })).ok === false)
  report.check('неизвестный вопрос — отказ, а не ошибка', (await a.ask('чужое', 'x')).ok === false)

  report.step('3. Переписка двух телефонов')
  const b = phone(folder('b'), options)
  await b.host.start()
  ok(await b.ask('setup', 'create'))
  const addressB = ok(await b.ask('request', 'profile')).address
  const chat = ok(await a.ask('request', 'chats.create', { address: addressB }))
  const invite = ok(await a.ask('request', 'chats.invite', { id: chat.id }))
  ok(await b.ask('request', 'chats.join', { invite }))
  const listed = async (one) => ok(await one.ask('request', 'chats.list'))
  const ready = await h.until(async () => (await listed(b)).some((c) => c.state === 'ready') && (await listed(a)).some((c) => c.state === 'ready'), 40000)
  report.check('чат открылся у обоих', ready)
  ok(await a.ask('request', 'msg.send', { id: chat.id, text: 'привет с телефона' }))
  const idB = (await listed(b))[0].id
  const came = await h.until(async () => ok(await b.ask('request', 'feed.read', { id: idB })).entries.some((m) => m.text === 'привет с телефона'), 40000)
  report.check('сообщение дошло', came)
  report.check('окно узнало об этом событием', b.events.some((e) => e.event === 'feed') && b.events.some((e) => e.event === 'chats'))

  report.step('4. Уведомления')
  const text = (one, id) => (one.system.notices.get(id) || {}).text
  report.check('пока Kot не на экране, о сообщении сказано уведомлением: от кого и что', await h.until(() => text(b, idB) === 'привет с телефона', 10000), text(b, idB))
  report.check('в заголовке — с кем чат: имени нет, поэтому адрес', b.system.notices.get(idB).title === address.slice(0, 6) + '…' + address.slice(-4))
  ok(await a.ask('request', 'msg.send', { id: chat.id, text: 'и второе' }))
  report.check('второе сообщение меняет то же уведомление', (await h.until(() => text(b, idB) === 'и второе', 20000)) && b.system.notices.size === 1 && b.system.notices.get(idB).count === 2)
  const last = ok(await b.ask('request', 'feed.read', { id: idB })).entries.at(-1).pos
  ok(await b.ask('request', 'feed.seen', { id: idB, pos: last }))
  report.check('прочитано — уведомления нет', await h.until(() => b.system.notices.size === 0, 10000))
  b.host.visible(true)
  ok(await a.ask('request', 'msg.send', { id: chat.id, text: 'при открытом окне' }))
  await h.until(async () => ok(await b.ask('request', 'feed.read', { id: idB })).entries.some((m) => m.text === 'при открытом окне'), 20000)
  await h.sleep(500)
  report.check('Kot на экране — уведомлений нет', b.system.notices.size === 0)
  report.check('о своих сообщениях уведомлений нет', a.system.notices.size === 0)

  // Связь с собеседником бывает раньше, чем Kot первый раз прочитал список чатов
  const start = Date.now()
  const talk = (id, at, unread = 1, history = false) => ({ id, state: 'ready', group: null, peer: address, peerName: id, contactName: '', unread, last: { text: 'слова', image: false, file: null, voice: false, at, history, mine: false } })
  const told = []
  const early = new Notices({
    list: async () => [talk('старое', start - 1000), talk('новое', start + 5), talk('прочитано', start + 5, 0), talk('с другого устройства', start + 5, 1, true)],
    ask: async (what, params) => void told.push(what + ' ' + params.tag),
    hidden: () => true,
    locked: () => false,
    quiet: async () => false,
    onerror: (err) => told.push(err.message)
  })
  await early.soon()
  report.check('ядро ещё поднимается — уведомлений нет', told.length === 0, told.join())
  await early.begin(start)
  report.check('пришло, пока Kot запускался, — уведомление есть; о старом и о перенесённом молчит', told.join() === 'notice.show новое', told.join())

  report.step('5. Код-пароль')
  a.host.visible(true)
  ok(await a.ask('lock', 'set', { passcode: 'Кот-2026' }))
  a.events.length = 0
  ok(await a.ask('lock', 'autolock', { autoLock: 60000 }))
  a.host.visible(false)
  a.host.hiddenAt = Date.now() - 30000
  a.host.visible(true)
  await a.host.gate.queue
  report.check('свернули ненадолго: Kot открыт', a.host.lock.locked === false)
  a.host.visible(false)
  a.host.hiddenAt = Date.now() - 61000
  a.host.lock.activeAt = a.host.hiddenAt
  a.host.visible(true)
  await a.host.gate.queue
  report.check('свернули надолго: вернулись — Kot закрыт', a.host.lock.locked === true && a.events.some((e) => e.event === 'locked'))
  report.check('закрытому окну ядро не отвечает', (await a.ask('request', 'chats.list')).ok === false)
  a.events.length = 0
  a.host.visible(false)
  ok(await b.ask('request', 'msg.send', { id: idB, text: 'пока закрыто' }))
  const inside = await h.until(async () => (await a.host.call('feed.read', { id: chat.id })).entries.some((m) => m.text === 'пока закрыто'), 40000)
  report.check('сообщение дошло и при закрытом, а событий окну нет', inside && a.events.length === 0, a.events.length)
  report.check('уведомление закрытого Kot не говорит, кто и что написал', await h.until(() => a.system.notices.size === 1, 10000) && [...a.system.notices.values()].every((n) => n.title === 'Kot' && n.chat === '' && !n.text.includes('пока')), [...a.system.notices.values()].map((n) => n.text).join())
  a.host.visible(true)
  report.check('Kot открыли — уведомление ушло', await h.until(() => a.system.notices.size === 0, 5000))
  report.check('неверный код — отказ', (await a.ask('lock', 'unlock', { passcode: 'не тот' })).error === 'Неверный код-пароль')
  report.check('верный открывает', ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' })).stage === 'ready')

  report.step('6. Пароль из «Сохранённых» и буфер обмена')
  const saved = ok(await a.ask('request', 'saved.open'))
  ok(await a.ask('request', 'saved.add', { card: { kind: 'secret', title: 'Почта', password: 'секрет-77', note: '' } }))
  const entry = ok(await a.ask('request', 'feed.read', { id: saved.id })).entries.find((m) => m.card && m.card.kind === 'secret')
  report.check('без код-пароля пароль не отдаётся', (await a.ask('secret', 'read', { id: saved.id, pos: entry.pos })).ok === false)
  ok(await a.ask('secret', 'open', { passcode: 'Кот-2026' }))
  ok(await a.ask('secret', 'copy', { id: saved.id, pos: entry.pos }))
  report.check('скопированный пароль помечен секретным', a.system.clip === 'секрет-77' && a.system.secretClip === true)

  report.step('7. Перезапуск и стирание')
  await a.host.close()
  report.check('скопированный пароль не переживает Kot', a.system.clip === '')
  a = phone(dir, options)
  await a.host.start()
  report.check('после перезапуска нужен код', ok(await a.ask('setup', 'state')).stage === 'locked')
  ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' }))
  report.check('личность и переписка на месте', ok(await a.ask('request', 'profile')).address === address && ok(await a.ask('request', 'feed.read', { id: chat.id })).entries.some((m) => m.text === 'пока закрыто'))
  ok(await a.ask('lock', 'lock'))
  report.check('код забыт: данные стёрты, можно начать сначала', ok(await a.ask('lock', 'erase')).stage === 'choose' && !fs.existsSync(file))
  ok(await a.ask('setup', 'create'))
  report.check('новая личность — другая, чатов нет', ok(await a.ask('request', 'profile')).address !== address && (await listed(a)).filter((c) => c.id !== saved.id).length === 0)

  await a.host.close()
  await b.host.close()
  await testnet.destroy()
}
