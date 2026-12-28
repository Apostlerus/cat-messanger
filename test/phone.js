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
const { Notices } = require('../core/notices')
const { flip, phone } = require('./fakephone')
const { Lock } = require('../electron/lock')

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

// Сколько в коде знаков: где это лежит и откуда берётся. Замок на компьютере тот же (electron/lock.js). Хранилище и сам
// замок на секрете здесь подставные: что код запечатывает секрет, проверяет набор vault
async function countsPasscode(report) {
  const lockWith = async (strong, text) => {
    const disk = { text }
    const store = { read: async () => disk.text, write: async (_, next) => { if (disk.full) throw new Error('Нет места'); disk.text = next }, strong: async () => strong }
    const call = async (method, { secret, sealed, passcode }) => {
      if (method === 'secret.seal') return passcode + '|' + secret
      return sealed.startsWith(passcode + '|') ? sealed.slice(passcode.length + 1) : null
    }
    const lock = new Lock({ file: '', store, call, idle: () => 0, busy: () => false, onidle() {} })
    clearInterval(lock.timer)
    await lock.check()
    if (text !== '') await lock.load()
    return { lock, disk }
  }
  const old = JSON.stringify({ locked: 1, autoLock: 60000, sealed: 'кот 2580|секрет' })
  const { lock, disk } = await lockWith(true, old)
  const wrong = await lock.open('кот 2581').catch((err) => err.message)
  report.check('код задан прежней сборкой: число знаков неизвестно, и неверный код его не выдаёт', wrong === 'Неверный код-пароль' && lock.length === null && disk.text === old)
  const opened = await lock.open('кот 2580')
  const record = JSON.parse(disk.text)
  report.check('верный код ввели — число знаков записано, остальное в записи прежнее', opened === 'секрет' && lock.length === 8 && record.length === 8 && record.autoLock === 60000 && record.sealed === 'кот 2580|секрет', disk.text)
  await lock.change('кот 2580', 'ко\u0438\u0306 1')
  report.check('код сменили — число новое; буква из двух частей считается за одну', lock.length === 5 && JSON.parse(disk.text).length === 5, String(lock.length))
  disk.full = true
  const refused = await lock.change('ко\u0438\u0306 1', 'кот').catch((err) => err.message)
  disk.full = false
  report.check('новый код не записался — ждём столько знаков, сколько в прежнем', refused === 'Нет места' && lock.length === 5 && (await lock.open('ко\u0438\u0306 1')) === 'секрет', refused)
  await lock.remove('ко\u0438\u0306 1')
  report.check('код убрали — и число забыто', lock.length === null && disk.text === 'секрет')
  const weak = await lockWith(false, '')
  await weak.lock.save('секрет', 'сова 22')
  await weak.lock.open('сова 22')
  report.check('хранилища системы нет — на диск число знаков не пишется', weak.lock.length === 7 && !('length' in JSON.parse(weak.disk.text)), weak.disk.text)
}

// Анна пишет человеку, у которого Kot на компьютере и на телефоне: телефон обязан сказать о сообщении сам
async function secondDevice(report, { folder, options, ok }) {
  const listed = async (one) => ok(await one.ask('request', 'chats.list'))
  const anna = phone(folder('anna'), { ...options, deviceName: 'Анна' })
  const pc = phone(folder('pc'), { ...options, deviceName: 'Компьютер' })
  let mob = phone(folder('mob'), options)
  for (const one of [anna, pc]) {
    await one.host.start()
    ok(await one.ask('setup', 'create'))
  }
  const pair = ok(await anna.ask('request', 'chats.create', { address: ok(await pc.ask('request', 'profile')).address }))
  ok(await pc.ask('request', 'chats.join', { invite: ok(await anna.ask('request', 'chats.invite', { id: pair.id })) }))
  const twosome = async (one) => (await listed(one)).find((c) => c.group === null && c.peer !== null && c.state === 'ready')
  for (const one of [anna, pc]) await h.until(async () => (await twosome(one)) !== undefined, 40000)
  const say = async (text) => ok(await anna.ask('request', 'msg.send', { id: pair.id, text }))
  const hears = (text) => h.until(() => [...mob.system.notices.values()].some((one) => one.text === text), 30000)
  await say('до телефона')
  await h.until(async () => ((await twosome(pc)).last || {}).text === 'до телефона', 20000)
  await mob.host.start()
  const { request } = ok(await mob.ask('setup', 'pair'))
  ok(await mob.ask('setup', 'finish', { response: ok(await pc.ask('request', 'devices.attest', { request })) }))
  mob.host.visible(false)
  await say('сразу после подключения')
  report.check('телефон только что подключён, и пишут не с него: уведомление есть', await hears('сразу после подключения'), JSON.stringify([...mob.system.notices.values()]))
  const came = await h.until(async () => (await twosome(mob)) !== undefined, 20000)
  report.check('о прежней переписке он молчит', came && (await twosome(mob)).unread === 1, came && (await twosome(mob)).unread)
  ok(await pc.ask('request', 'msg.send', { id: (await twosome(pc)).id, text: 'ответ с компьютера' }))
  report.check('ответили с компьютера — уведомление с телефона ушло', await h.until(() => mob.system.notices.size === 0, 20000))
  await pc.host.close()
  await say('компьютер выключен')
  report.check('компьютер выключен — телефон узнаёт сам', await hears('компьютер выключен'))
  await mob.host.close()
  await say('пока телефон спал')
  mob = phone(folder('mob'), { ...options, left: [] })
  mob.host.visible(false)
  await mob.host.start()
  report.check('Kot на телефоне закрывали — пропущенное сказано при запуске', await hears('пока телефон спал'), JSON.stringify([...mob.system.notices.values()]))

  for (const one of [anna, mob]) await one.host.close()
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
  // Состояние одно на все свои устройства: его могли включить на компьютере, и телефон не должен замолчать совсем
  b.host.visible(false)
  ok(await b.ask('request', 'profile.update', { state: 'dnd' }))
  ok(await a.ask('request', 'msg.send', { id: chat.id, text: 'потише' }))
  report.check('«Не беспокоить» — уведомление есть, но без звука', (await h.until(() => text(b, idB) === 'потише', 20000)) && b.system.notices.get(idB).silent === true, JSON.stringify(b.system.notices.get(idB)))
  ok(await b.ask('request', 'profile.update', { state: 'online' }))
  ok(await a.ask('request', 'msg.send', { id: chat.id, text: 'погромче' }))
  report.check('снова «В сети» — уведомление обычное', (await h.until(() => text(b, idB) === 'погромче', 20000)) && b.system.notices.get(idB).silent === undefined, JSON.stringify(b.system.notices.get(idB)))
  b.host.visible(true)
  report.check('о своих сообщениях уведомлений нет', a.system.notices.size === 0)

  // Связь с собеседником бывает раньше, чем Kot первый раз прочитал список чатов
  const start = Date.now()
  const talk = (id, at, unread = 1, history = false, more = {}) => {
    const last = { text: 'слова', image: false, file: null, voice: false, at, history, mine: false }
    return { id, state: 'ready', group: null, peer: address, peerName: id, contactName: '', unread, last, notify: 'all', waits: unread, news: last, ...more }
  }
  const told = []
  const early = new Notices({
    guests: async () => [{ address: 'a'.repeat(52), name: 'Давний', at: start - 1000 }],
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

  // О чём уведомлять, человек выбирает у каждого чата: правило считает ядро, уведомления берут готовое
  let list = [talk('тихий', start - 1000, 0, false, { notify: 'none', waits: 0 }), talk('когда зовут', start - 1000, 0, false, { notify: 'mentions' })]
  const heard = []
  const picky = new Notices({ guests: async () => [], list: async () => list, ask: async (what, { tag, text = '' }) => void heard.push([what.slice(7), tag, text].join('|')), hidden: () => true, locked: () => false, quiet: async () => false, onerror: (err) => heard.push(err.message) })
  await picky.begin(start)
  const then = async (next) => {
    list = next
    heard.length = 0
    await picky.soon()
    return heard.join()
  }
  const mute = await then([talk('тихий', start + 5, 3, false, { notify: 'none', waits: 0 }), talk('когда зовут', start + 5, 3, false, { notify: 'mentions', waits: 0, news: null })])
  report.check('чат без уведомлений и сообщения, которые никого не зовут, — молчит', mute === '', mute)
  const called = { ...talk('x', start + 6).last, text: '@Борис, где ты?' }
  const loud = await then([list[0], talk('когда зовут', start + 7, 4, false, { notify: 'mentions', waits: 1, news: called })])
  report.check('позвали — уведомление, и в нём то сообщение, что звало, а не последнее', loud === 'show|когда зовут|@Борис, где ты?', loud)
  const back = await then([talk('тихий', start + 5, 3), list[1]])
  report.check('чату вернули уведомления — о прежнем непрочитанном молчит', back === '', back)
  const more = await then([talk('тихий', start + 9, 4), list[1]])
  report.check('а о новом скажет', more === 'show|тихий|слова', more)

  // Несколько фото, отправленных сразу, приходят отдельными сообщениями: звонить о каждом незачем, а сказать надо о последнем
  let pack = []
  const chimes = []
  const crowd = new Notices({ guests: async () => [], list: async () => pack, ask: async (what, { tag, text = '', count, again }) => void chimes.push([what.slice(7), tag, text, count, again === true].join('|')), hidden: () => true, locked: () => false, pause: 300, onerror: (err) => chimes.push(err.message) })
  await crowd.begin(start)
  const photo = (n) => talk('фото', start + 10 + n, n, false, { news: { ...talk('фото', start + 10 + n).last, text: 'фото ' + n } })
  for (let n = 1; n <= 6; n++) {
    pack = [photo(n)]
    await crowd.soon()
  }
  report.check('пачка сообщений: о первом сказано сразу, об остальных пока нет', chimes.join() === 'show|фото|фото 1|1|false', chimes.join())
  await h.until(() => chimes.length > 1, 3000)
  await h.sleep(400)
  report.check('потом то же уведомление говорит о последнем и второй раз не звонит', chimes.join() === 'show|фото|фото 1|1|false,show|фото|фото 6|6|true', chimes.join())
  await h.sleep(300)
  pack = [photo(7)]
  await crowd.soon()
  report.check('а следующее, спустя время, снова звонит', chimes.at(-1) === 'show|фото|фото 7|7|false', chimes.join())
  pack = [photo(8)]
  await crowd.soon()
  pack = [talk('фото', start + 20, 0)]
  await crowd.soon()
  await h.sleep(400)
  report.check('прочитали раньше, чем уведомление сменилось, — оно ушло и не вернулось', chimes.at(-1) === 'hide|фото|||false' && chimes.length === 4, chimes.join())
  pack = [photo(9)]
  await crowd.soon()
  // Часы телефона исправились сами, как только появилась сеть: на час назад
  const clock = Date.now
  Date.now = () => clock() - 60 * 60 * 1000
  pack = [photo(10)]
  await crowd.soon()
  Date.now = clock
  report.check('часы перевели назад — о новом сказано сразу и со звуком', chimes.at(-1) === 'show|фото|фото 10|10|false' && chimes.length === 6, chimes.join())

  report.step('5. Просьбы о чате по приглашению в Kot')
  const c = phone(folder('c'), options)
  await c.host.start()
  ok(await c.ask('setup', 'create'))
  ok(await c.ask('request', 'profile.rename', { name: 'Вера' }))
  const open = ok(await b.ask('request', 'guests.invite'))
  b.host.visible(false)
  const asked = ok(await c.ask('request', 'chats.join', { invite: 'Пиши мне в Kot:\n' + open }))
  report.check('по приглашению в Kot чат сразу не начинается: просьба отправлена', asked.id === null && ok(await c.ask('request', 'guests')).asks.length === 1, JSON.stringify(asked))
  const plea = () => b.system.notices.get('guests')
  report.check('хозяину сказано, кто хочет написать', (await h.until(() => plea() !== undefined, 40000)) && plea().title === 'Вера' && plea().text === 'Хочет написать вам' && plea().chat === 'guests', JSON.stringify(plea()))
  report.check('окно узнало событием', b.events.some((e) => e.event === 'guests'))
  const [guest] = ok(await b.ask('request', 'guests')).guests
  ok(await b.ask('request', 'guests.accept', { address: guest.address }))
  report.check('приняли — уведомления о просьбе нет', await h.until(() => plea() === undefined, 10000))
  report.check('и чат есть у обоих', await h.until(async () => (await listed(c)).some((one) => one.state === 'ready' && one.peer === addressB) && (await listed(b)).some((one) => one.state === 'ready' && one.peer === guest.address), 40000))
  b.host.visible(true)
  await c.host.close()

  let covered = false
  let still = false
  let people = []
  const said = []
  const many = new Notices({
    list: async () => [],
    guests: async () => people,
    ask: async (what, { tag, title = '', text = '' }) => void said.push([what.slice(7), tag, title, text].join('|')),
    hidden: () => true,
    locked: () => covered,
    quiet: async () => still,
    pause: 0,
    onerror: (err) => said.push(err.message)
  })
  await many.begin(start)
  const ask = (name) => ({ address: (name || 'x').charCodeAt(0) + 'a'.repeat(50), name, at: start + 5 })
  const next = async (list) => {
    people = list
    said.length = 0
    await many.soon()
    return said.join()
  }
  await next([ask('Анна')])
  const both = await next([ask('Анна'), ask('Борис')])
  report.check('просят несколько — уведомление одно на всех', both === 'show|guests|Просьбы о чате: 2|Анна, Борис', both)
  const fewer = await next([ask('Борис')])
  report.check('на одну ответили — о прежних второй раз не звонит', fewer === '', fewer)
  still = true
  const calm = await next([ask('Борис'), ask('Вера')])
  still = false
  report.check('так просит компьютер при «Не беспокоить» — молчит', calm === '', calm)
  covered = true
  const dark = await next([ask('Борис'), ask('Вера'), ask('Глеб')])
  report.check('под замком — без имени', dark === 'show|hidden|Kot|Вас просят начать чат. Введите код, чтобы посмотреть', dark)
  const gone = await next([])
  report.check('ответили на другом своём устройстве — уведомления ушли', gone === 'hide|guests||,hide|hidden||', gone)

  report.step('6. Файлы, картинки и голосовые')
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
  ok(await b.ask('files', 'copyPicture', { id: idB, pos: picture.pos, name: 'Kot 2026-12-20' }))
  const under = ok(await b.ask('files', 'drawPicture', { id: idB, pos: picture.pos, name: 'Kot 2026-12-20' }))
  report.check('скопировать её и дорисовать — из той же временной копии', b.system.clipPicture === b.system.shown[2].path && under.path === b.system.clipPicture, JSON.stringify([b.system.clipPicture, under]))

  // Выбранные в галерее картинки уже лежат у системы: окно называет ярлык, а байты берёт сам Kot
  const ready2 = path.join(folder('выбранное'), 'готовая.png')
  fs.writeFileSync(ready2, png)
  for (const ticket of ['первая', 'вторая', 'чужая']) a.system.picked.set(ticket, ready2)
  ok(await a.ask('request', 'picture.send', { id: chat.id, ticket: 'первая', mime: 'image/png', width: 1, height: 1, text: 'две сразу' }))
  ok(await a.ask('request', 'picture.send', { id: chat.id, ticket: 'вторая', mime: 'image/png', width: 1, height: 1, text: '' }))
  const pair = async () => ok(await b.ask('request', 'feed.read', { id: idB })).entries.filter((m) => m.image !== null && m.image.state === 'ready').slice(1)
  await h.until(async () => (await pair()).length === 2, 40000)
  const both2 = await pair()
  report.check('картинки по ярлыкам дошли по порядку, подпись у первой', both2.map((m) => m.text).join('|') === 'две сразу|', both2.map((m) => m.text).join('|'))
  const same = ok(await b.ask('request', 'picture.read', { id: idB, pos: both2[1].pos }))
  report.check('и байты в них те самые', same !== null && same.data === b4a.toString(png, 'base64'))
  report.check('ядро отказало — картинка остаётся выбранной, а отправленные отпущены', (await a.ask('request', 'picture.send', { id: 'нет такого', ticket: 'чужая', mime: 'image/png', width: 1, height: 1, text: '' })).ok === false && [...a.system.picked.keys()].join() === 'чужой чат,чужая', [...a.system.picked.keys()].join())
  report.check('ярлык забыт — отказ понятными словами', (await a.ask('request', 'picture.send', { id: chat.id, ticket: 'первая', mime: 'image/png', width: 1, height: 1, text: '' })).error === 'Файл больше не выбран: выберите его ещё раз')

  report.step('7. Превью ссылок')
  const site = 'https://kot.example/cat'
  const jpeg = { mime: 'image/jpeg', data: 'AAAA', width: 8, height: 4 }
  a.system.web = { [site]: '<meta property="og:title" content="Манул"><meta property="og:image" content="/cat.jpg">', 'https://kot.example/cat.jpg': jpeg }
  const page = ok(await a.ask('links', 'preview', { url: site }))
  report.check('страницу и картинку приносит приложение, разбирает их Kot', page.title === 'Манул' && page.picture.data === 'AAAA' && a.system.sites.join() === site + ',https://kot.example/cat.jpg', JSON.stringify(page))
  report.check('страница не открылась — превью просто нет', ok(await a.ask('links', 'preview', { url: 'https://kot.example/нет' })) === null)
  report.check('открыть ссылку Kot без окна не берётся', (await a.ask('links', 'open', { url: site })).ok === false)

  report.step('8. Код-пароль')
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
  a.system.sites.length = 0
  report.check('закрытый Kot на сайты не ходит, найденное раньше забыто', (await a.ask('links', 'preview', { url: site })).ok === false && a.system.sites.length === 0 && a.host.previews.known.size === 0)
  a.events.length = 0
  a.host.visible(false)
  ok(await b.ask('request', 'msg.send', { id: idB, text: 'пока закрыто' }))
  const inside = await h.until(async () => (await a.host.call('feed.read', { id: chat.id })).entries.some((m) => m.text === 'пока закрыто'), 40000)
  report.check('сообщение дошло и при закрытом, а событий окну нет', inside && a.events.length === 0, a.events.length)
  report.check('уведомление закрытого Kot не говорит, кто и что написал', await h.until(() => a.system.notices.size === 1, 10000) && [...a.system.notices.values()].every((n) => n.title === 'Kot' && n.chat === '' && !n.text.includes('пока')), [...a.system.notices.values()].map((n) => n.text).join())
  a.host.visible(true)
  report.check('Kot открыли — уведомление ушло', await h.until(() => a.system.notices.size === 0, 5000))
  // Замок на экране ничего не показывает: без уведомления человек не узнал бы о сообщении совсем
  ok(await b.ask('request', 'msg.send', { id: idB, text: 'у самого замка' }))
  report.check('закрытый Kot на экране: о новом сказано и тут, без слов', (await h.until(() => a.system.notices.size === 1, 40000)) && [...a.system.notices.values()].every((n) => n.title === 'Kot' && n.chat === '' && !n.text.includes('замка')), JSON.stringify([...a.system.notices.values()]))
  report.check('окно знает, сколько в коде знаков: набранный целиком проверит само', ok(await a.ask('setup', 'state')).length === 8)
  report.check('неверный код — отказ', (await a.ask('lock', 'unlock', { passcode: 'не тот' })).error === 'Неверный код-пароль')
  report.check('с неверным уведомление остаётся', a.system.notices.size === 1)
  report.check('верный открывает', ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' })).stage === 'ready')
  report.check('и уведомление уходит вместе с замком', await h.until(() => a.system.notices.size === 0, 5000))

  await countsPasscode(report)

  report.step('9. Пароль из «Сохранённых» и буфер обмена')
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

  report.step('10. Напоминания')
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

  report.step('11. Перезапуск и стирание')
  await a.host.close()
  report.check('скопированный пароль не переживает Kot', a.system.clip === '')
  const stale = { kind: 'reminder', tag: 'x', text: 'давно сделано' }
  a = phone(dir, { ...options, left: [...a.system.notices, ['x', stale], ['flowers', flowers]] })
  await a.host.start()
  report.check('от прошлого запуска уведомлений с текстом не остаётся', await h.until(() => a.system.notices.size === 0, 5000))
  ok(await a.host.system('alarm', {}))
  report.check('будильник при закрытом Kot просит его открыть и молчит о чём', rung().length === 1 && rung()[0].text === 'Откройте Kot, чтобы прочитать')
  const asleep = ok(await a.ask('setup', 'state'))
  report.check('после перезапуска нужен код, и сколько в нём знаков, не забыто', asleep.stage === 'locked' && asleep.length === 8, JSON.stringify(asleep))
  // Ядро поднимается уже после верного кода, и новое приходит как раз тогда: человек у экрана, звонить ему незачем
  const { gate } = a.host
  const { boot } = gate
  const hides = [gate.covered]
  gate.boot = async (secret) => {
    await boot(secret)
    hides.push(gate.covered, gate.lock.locked)
  }
  ok(await a.ask('lock', 'unlock', { passcode: 'Кот-2026' }))
  report.check('верный код набран, а Kot ещё открывается: запертым он уже не считается', hides.join() === 'true,false,true' && gate.covered === false, hides.join())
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

  report.step('12. Телефон — второе устройство человека')
  await secondDevice(report, { folder, options, ok })
  await testnet.destroy()
}
