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

  report.step('5. Файлы, картинки и голосовые')
  const find = async (one, id, fits) => ok(await one.ask('request', 'feed.read', { id })).entries.find(fits)
  const bytes = b4a.alloc(300000, 'кот и рыба, ')
  const source = path.join(folder('выбранное'), 'Отчёт за год.txt')
  fs.writeFileSync(source, bytes)
  a.system.picked.set('ярлык', source)
  a.events.length = 0
  ok(await a.ask('request', 'file.send', { id: chat.id, ticket: 'ярлык', text: 'вот он', path: '/чужой/путь', source: { chunks: ['x'], size: 1 } }))
  report.check('ушёл именно выбранный файл, ярлык больше не нужен', a.system.picked.size === 0 && (await find(a, chat.id, (m) => m.file !== null && m.file.name === 'Отчёт за год.txt' && m.file.size === bytes.byteLength && m.text === 'вот он')) !== undefined)
  report.check('окно видело, как файл записывается', a.events.some((e) => e.event === 'sending' && e.data.ticket === 'ярлык' && e.data.done === bytes.byteLength))
  report.check('без ярлыка файл не отправить', (await a.ask('request', 'file.send', { id: chat.id, path: source })).error === 'Файл больше не выбран: выберите его ещё раз')
  a.system.picked.set('чужой чат', source)
  report.check('ядро отказало — выбранное остаётся выбранным', (await a.ask('request', 'file.send', { id: 'нет такого', ticket: 'чужой чат' })).ok === false && a.system.picked.has('чужой чат'))

  let file2
  await h.until(async () => (file2 = await find(b, idB, (m) => m.file !== null && m.file.state === 'ready')) !== undefined, 40000)
  const at = { id: idB, pos: file2.pos, name: file2.file.name }
  const savedAs = ok(await b.ask('files', 'save', at))
  report.check('«Сохранить»: файл в «Загрузках» такой же, каким его отправили', savedAs.path === 'Отчёт за год.txt' && b4a.equals(fs.readFileSync(path.join(b.system.outside, 'downloads', 'Kot', savedAs.path)), bytes))
  b.system.full = true
  report.check('записать не вышло — ошибка, недописанного файла нет', (await b.ask('files', 'save', { ...at, name: 'мало места.txt' })).ok === false && !fs.existsSync(path.join(b.system.outside, 'downloads', 'Kot', 'мало места.txt')))
  b.system.full = false
  ok(await b.ask('files', 'open', at))
  ok(await b.ask('files', 'share', at))
  const [opened, shared] = b.system.shown
  report.check('«Открыть» и «Поделиться» отдают одну временную копию', opened.share === false && shared.share === true && opened.path === shared.path && path.basename(opened.path) === 'Отчёт за год.txt' && b4a.equals(fs.readFileSync(opened.path), bytes))
  report.check('программу Kot не открывает', /не ставит программы/.test((await b.ask('files', 'open', { ...at, name: 'Игра.APK' })).error) && b.system.shown.length === 2)
  b.host.files.tidy(Date.now() + 59 * 60000)
  const early2 = fs.existsSync(opened.path)
  b.host.files.tidy(Date.now() + 61 * 60000)
  report.check('через час копия стирается', early2 && !fs.existsSync(opened.path))

  const png = b4a.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  ok(await a.ask('request', 'picture.send', { id: chat.id, data: b4a.toString(png, 'base64'), mime: 'image/png', width: 1, height: 1, text: '' }))
  let picture
  await h.until(async () => (picture = await find(b, idB, (m) => m.image !== null && m.image.state === 'ready')) !== undefined, 40000)
  const shot = ok(await b.ask('files', 'savePicture', { id: idB, pos: picture.pos, name: 'Kot 2026-12-20' }))
  report.check('картинка сохраняется в галерею с расширением по её виду', shot.path === 'Kot 2026-12-20.png' && b4a.equals(fs.readFileSync(path.join(b.system.outside, 'pictures', 'Kot', shot.path)), png))
  ok(await b.ask('files', 'sharePicture', { id: idB, pos: picture.pos, name: 'Kot 2026-12-20' }))
  report.check('картинкой можно поделиться', b.system.shown.length === 3 && b4a.equals(fs.readFileSync(b.system.shown[2].path), png))

  report.step('6. Код-пароль')
  a.host.visible(true)
  ok(await a.ask('lock', 'set', { passcode: 'Кот-2026' }))
  a.events.length = 0
  ok(await a.ask('lock', 'autolock', { autoLock: 60000 }))
  a.host.visible(false)
  a.host.hiddenAt = Date.now() - 30000
  a.host.visible(true)
  await a.host.gate.queue
  report.check('свернули ненадолго: Kot открыт', a.host.lock.locked === false)
  ok(await a.ask('files', 'sharePicture', { id: chat.id, pos: (await find(a, chat.id, (m) => m.image !== null)).pos, name: 'x' }))
  const copy = a.system.shown[0].path
  const before = fs.existsSync(copy)
  a.host.visible(false)
  a.host.hiddenAt = Date.now() - 61000
  a.host.lock.activeAt = a.host.hiddenAt
  a.host.visible(true)
  await a.host.gate.queue
  report.check('свернули надолго: вернулись — Kot закрыт', a.host.lock.locked === true && a.events.some((e) => e.event === 'locked'))
  report.check('вместе с Kot закрываются и временные копии: их больше нет', before && !fs.existsSync(copy))
  report.check('закрытому окну файлов не отдают', (await a.ask('files', 'save', { id: chat.id, pos: 0, name: 'x' })).ok === false)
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

  report.step('7. Пароль из «Сохранённых» и буфер обмена')
  const saved = ok(await a.ask('request', 'saved.open'))
  ok(await a.ask('request', 'saved.add', { card: { kind: 'secret', title: 'Почта', password: 'секрет-77', note: '' } }))
  const entry = ok(await a.ask('request', 'feed.read', { id: saved.id })).entries.find((m) => m.card && m.card.kind === 'secret')
  report.check('без код-пароля пароль не отдаётся', (await a.ask('secret', 'read', { id: saved.id, pos: entry.pos })).ok === false)
  ok(await a.ask('secret', 'open', { passcode: 'Кот-2026' }))
  ok(await a.ask('secret', 'copy', { id: saved.id, pos: entry.pos }))
  report.check('скопированный пароль помечен секретным', a.system.clip === 'секрет-77' && a.system.secretClip === true)
  a.system.clip = 'другое'
  await a.host.secrets.wipe()
  report.check('человек скопировал что-то ещё — оно остаётся', a.system.clip === 'другое')
  ok(await a.ask('secret', 'copy', { id: saved.id, pos: entry.pos }))
  a.system.blind = true
  await a.host.secrets.wipe()
  report.check('Kot свёрнут, и буфер ему не прочесть — пароль стёрт всё равно', a.system.clip === '')
  a.system.blind = false

  report.step('8. Напоминания')
  const SOON = 1500
  const rung = () => [...a.system.notices.values()].filter((n) => n.kind === 'reminder')
  const remind = async (text) => {
    const at = Date.now() + SOON
    ok(await a.ask('request', 'saved.add', { card: { kind: 'remind', text, at, repeat: 'none' } }))
    return at
  }
  const due = await remind('Позвонить маме')
  report.check('системный будильник стоит на время напоминания', (await h.until(() => a.system.alarm === due, 5000)) && rung().length === 0)
  report.check('времени в событиях окна нет', !a.events.some(({ event }) => event === 'alarm'))
  await h.until(() => rung().length === 1, 10000)
  const [bell] = rung()
  report.check('сработало: уведомление с текстом и тремя кнопками', bell.title === 'Напоминание' && bell.text === 'Позвонить маме' && bell.actions.join() === 'Готово,Через 10 минут,Через час', JSON.stringify(bell))
  report.check('в нём время напоминания: по нему второй раз не звонят', bell.at === due, bell.at)
  report.check('нажатие на него ведёт к самому напоминанию', bell.id === saved.id && typeof ok(await a.ask('request', 'feed.locate', { id: bell.id, msg: bell.msg })) === 'number')
  report.check('больше ждать нечего — будильника нет', a.system.alarm === null)
  report.check('кнопка «Через 10 минут» откладывает', (await a.host.system('button', { id: bell.id, msg: bell.msg, button: 1 })).ok && (await h.until(() => rung().length === 0, 5000)))
  report.check('и будильник переставлен', (await h.until(() => a.system.alarm !== null, 5000)) && Math.abs(a.system.alarm - Date.now() - 600000) < 10000, a.system.alarm - Date.now())
  report.check('кнопки, которой нет, не бывает', (await a.host.system('button', { id: bell.id, msg: bell.msg, button: 3 })).ok === false)
  await remind('Полить цветы')
  await h.until(() => rung().length === 1, 10000)
  const [flowers] = rung()
  ok(await a.ask('lock', 'lock'))
  report.check('Kot закрыли кодом — уведомление с текстом ушло', rung().length === 0)
  report.check('и кнопки из него больше не действуют', (await a.host.system('button', { id: flowers.id, msg: flowers.msg, button: 0 })).error === 'Приложение заблокировано')
  ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' }))
  await remind('Вынести мусор')
  ok(await a.ask('lock', 'lock'))
  report.check('под замком — без текста и без кнопок', (await h.until(() => rung().length === 1, 10000)) && rung()[0].text === 'Откройте Kot, чтобы прочитать' && rung()[0].actions.length === 0, JSON.stringify(rung()))
  ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' }))
  ok(await a.ask('secret', 'open', { passcode: 'Кот-2026' }))
  ok(await a.ask('secret', 'copy', { id: saved.id, pos: entry.pos }))

  report.step('9. Перезапуск и стирание')
  await a.host.close()
  report.check('скопированный пароль не переживает Kot', a.system.clip === '')
  const stale = { kind: 'reminder', tag: 'x', text: 'давно сделано' }
  a = phone(dir, { ...options, left: [...a.system.notices, ['x', stale], ['flowers', flowers]] })
  await a.host.start()
  report.check('от прошлого запуска уведомлений с текстом не остаётся', await h.until(() => a.system.notices.size === 0, 5000))
  ok(await a.host.system('alarm', {}))
  report.check('будильник при закрытом Kot просит его открыть и молчит о чём', rung().length === 1 && rung()[0].text === 'Откройте Kot, чтобы прочитать')
  report.check('после перезапуска нужен код', ok(await a.ask('setup', 'state')).stage === 'locked')
  ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' }))
  const names = () => rung().map(({ title, text, actions }) => title + ': ' + text + ' ' + actions.length).sort()
  report.check('открыли — видно, о чём напоминания, а просьба открыть ушла', (await h.until(() => rung().length === 2, 5000)) && names().join() === 'Напоминание: Вынести мусор 3,Напоминание: Полить цветы 3', names().join())
  const waiting = ok(await a.ask('request', 'saved.reminders')).due
  report.check('сработавшее за секунды до запуска пропущенным не названо', waiting.some((one) => !one.missed), JSON.stringify(waiting.map((one) => [one.text, one.missed])))
  report.check('что о них уже звонили, система помнит', await h.until(() => a.system.kept !== null && a.system.kept.length === 2, 5000), JSON.stringify(a.system.kept))
  report.check('и будильник снова ждёт отложенного', a.system.alarm !== null)
  report.check('личность и переписка на месте', ok(await a.ask('request', 'profile')).address === address && ok(await a.ask('request', 'feed.read', { id: chat.id })).entries.some((m) => m.text === 'пока закрыто'))
  ok(await a.ask('lock', 'lock'))
  report.check('код забыт: данные стёрты, можно начать сначала', ok(await a.ask('lock', 'erase')).stage === 'choose' && !fs.existsSync(file))
  report.check('вместе с ними ушли уведомления и будильник', (await h.until(() => a.system.notices.size === 0, 5000)) && a.system.alarm === null)
  report.check('и память о том, что звонило', await h.until(() => a.system.kept.length === 0, 5000))
  ok(await a.ask('setup', 'create'))
  report.check('новая личность — другая, чатов нет', ok(await a.ask('request', 'profile')).address !== address && (await listed(a)).filter((c) => c.id !== saved.id).length === 0)

  await a.host.close()
  await b.host.close()
  await testnet.destroy()
}
