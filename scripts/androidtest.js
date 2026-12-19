// Проверка Kot для Android на виртуальном телефоне: экраны, переписка с Kot на компьютере, работа в фоне, замок.
//
//   node scripts/node22.js scripts/android.js test     сборка для проверок: out/android/Kot-test.apk
//   node scripts/node22.js scripts/androidtest.js      установить её и пройти по экранам
//     --installed       не устанавливать: взять то, что уже стоит
//     --on emulator-N   какой эмулятор, если запущено несколько
//     --only 4,7        только эти части (первые две идут всегда)
//
// Нужен запущенный эмулятор (scripts/android.js run emulator -avd …). Настоящих телефонов проверка не трогает: в начале она стирает данные Kot.
// Сеть своя: узлы DHT работают на этом компьютере. Нажатия и набор — через adb, что на экране — через uiautomator.
const { spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const createTestnet = require('hyperdht/testnet')
const h = require('../test/helpers')
const { phone: fakePhone } = require('../test/fakephone')

const ROOT = path.join(__dirname, '..')
const ADB = path.join(process.env.KOT_ANDROID || 'F:\\android', 'sdk', 'platform-tools', 'adb.exe')
const APK = path.join(ROOT, 'out', 'android', 'Kot-test.apk')
// Снимки экрана; своя папка у каждой версии Android
let shots = path.join(ROOT, '.data', 'android')
const APP = 'kot.messenger'

let serial = null
// Что не влезает в одну строку: время встаёт в конце последней
const LONG = 'Манул, он же палласов кот, размером с домашнюю кошку, а шерсть у него самая густая среди кошачьих: до девяти тысяч волосков на квадратный сантиметр.\n\nБегает он плохо и от опасности прячется.'

const failed = []
let passed = 0

function adb(args, { input, binary = false, quiet = false } = {}) {
  const result = spawnSync(ADB, [...(serial === null ? [] : ['-s', serial]), ...args], { input, maxBuffer: 64 * 1024 * 1024 })
  if (result.error) throw result.error
  if (result.status !== 0 && !quiet) throw new Error('adb ' + args.slice(0, 4).join(' ') + ': ' + String(result.stderr || result.stdout).trim())
  return binary ? result.stdout : String(result.stdout)
}
const shell = (command, options) => adb(['shell', command], options)

const step = (title) => console.log('\n' + title)
// Часть проверки. С --only 7 или --only 4,7 идут только названные: первые две нужны всем остальным
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',').map(Number) : null
async function part(number, title, run) {
  if (only !== null && !only.includes(number)) return
  step(number + '. ' + title)
  await run()
}
function check(title, ok, more) {
  if (ok) passed++
  else failed.push(title)
  console.log((ok ? '  ДА   ' : '  НЕТ  ') + title + (ok || more === undefined ? '' : ' — ' + more))
}

// Адрес этого компьютера, по которому его видит эмулятор. Лучше внутренний переходник Hyper-V: в домашнюю сеть
// проверочные узлы тогда не смотрят
function hostAddress() {
  const found = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => list.filter((one) => one.family === 'IPv4' && !one.internal && !one.address.startsWith('169.254.')).map((one) => ({ name, address: one.address })))
  const inner = found.find((one) => one.name.startsWith('vEthernet'))
  if (inner !== undefined) return inner.address
  if (found.length === 0) throw new Error('У компьютера нет сетевого адреса')
  return found[0].address
}

// --- экран ---

const UNESCAPE = { '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&', '&#10;': '\n' }
const plain = (text) => text.replace(/&(quot|apos|lt|gt|amp|#10);/g, (code) => UNESCAPE[code])

// Всё, что сейчас на экране: { id, text, desc, box, on }
function screen() {
  const xml = shell('uiautomator dump /sdcard/kot-ui.xml >/dev/null 2>&1; cat /sdcard/kot-ui.xml', { quiet: true })
  return [...xml.matchAll(/<node ([^>]*)>/g)].map(([, attrs]) => {
    const of = (name) => plain((new RegExp(' ' + name + '="([^"]*)"').exec(' ' + attrs) || ['', ''])[1])
    const box = (/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(of('bounds')) || [0, 0, 0, 0, 0]).slice(1).map(Number)
    return { id: of('resource-id'), text: of('text'), desc: of('content-desc'), box, enabled: of('enabled') === 'true' }
  })
}

const matches = (node, what) => (typeof what === 'string' ? node.id === what : (what.id === undefined || node.id === what.id) && (what.exact === undefined || node.text === what.exact) && (what.text === undefined || node.text.includes(what.text) || node.desc.includes(what.text)))
const visible = (node) => node.box[2] > node.box[0] && node.box[3] > node.box[1]

// Ждёт, пока на экране появится нужное: по testID или { id, text, exact }, где exact — надпись целиком
async function see(what, ms = 15000) {
  const till = Date.now() + ms
  for (;;) {
    const node = screen().find((one) => matches(one, what) && visible(one))
    if (node !== undefined) return node
    if (Date.now() > till) return null
    await h.sleep(300)
  }
}
async function gone(what, ms = 15000) {
  return h.until(async () => !screen().some((one) => matches(one, what) && visible(one)), ms)
}
const middle = (node) => [Math.round((node.box[0] + node.box[2]) / 2), Math.round((node.box[1] + node.box[3]) / 2)]

async function need(what, ms) {
  const node = await see(what, ms)
  if (node === null) {
    shot('нет-' + (typeof what === 'string' ? what : what.id || 'текста'))
    throw new Error('На экране нет: ' + JSON.stringify(what))
  }
  return node
}
async function tap(what, ms) {
  const [x, y] = middle(await need(what, ms))
  shell(`input tap ${x} ${y}`)
  await h.sleep(350)
}
async function hold(what) {
  const [x, y] = middle(await need(what))
  shell(`input swipe ${x} ${y} ${x} ${y} 700`)
  await h.sleep(500)
}
// Листает ленту вверх, к раннему, пока нужное не покажется
async function reach(what, swipes = 12) {
  for (let i = 0; i < swipes; i++) {
    const node = screen().find((one) => matches(one, what) && visible(one))
    if (node !== undefined) return node
    const feed = await need('feed')
    const [x] = middle(feed)
    const step = Math.round((feed.box[3] - feed.box[1]) / 2)
    shell(`input swipe ${x} ${feed.box[1] + 20} ${x} ${feed.box[1] + 20 + step} 400`)
    await h.sleep(700)
  }
  return null
}
// Нажимает строку настроек. На маленьком экране она бывает ниже края или под кнопками системы: сначала листает к ней
async function pick(id) {
  const [width, height] = /(\d+)x(\d+)\s*$/.exec(shell('wm size').trim()).slice(1).map(Number)
  for (let i = 0; i < 5; i++) {
    const node = await see(id, i === 0 ? 3000 : 500)
    if (node !== null && middle(node)[1] < height * 0.88) break
    shell(`input swipe ${width / 2} ${Math.round(height * 0.75)} ${width / 2} ${Math.round(height * 0.4)} 400`)
    await h.sleep(600)
  }
  await tap(id)
}
// Набирает латиницу и знаки: другого input не умеет
async function type(what, text) {
  await tap(what)
  for (let at = 0; at < text.length; at += 100) shell("input text '" + text.slice(at, at + 100).replace(/ /g, '%s').replace(/'/g, "'\\''") + "'")
  await h.sleep(300)
}
const key = (name) => shell('input keyevent KEYCODE_' + name)
async function back() {
  key('BACK')
  await h.sleep(500)
}
const open = () => shell(`am start -W -n ${APP}/.MainActivity`)

function shot(name) {
  fs.mkdirSync(shots, { recursive: true })
  fs.writeFileSync(path.join(shots, name + '.png'), adb(['exec-out', 'screencap', '-p'], { binary: true }))
}

// Заголовки и тексты уведомлений Kot
const notices = () => {
  const text = shell('dumpsys notification --noredact')
  return text
    .split(/NotificationRecord\(/)
    .slice(1)
    .filter((part) => part.includes('pkg=' + APP))
    .map((part) => ({ title: (/android\.title=String \((.*)\)/.exec(part) || [])[1] || '', text: (/android\.text=String \((.*)\)/.exec(part) || [])[1] || '' }))
}

// Держит ли Kot связь: работает ли служба с постоянным уведомлением
const service = () => /isForeground=true/.test(shell('dumpsys activity services ' + APP, { quiet: true }))

// Пока идёт fn, у телефона выключен Wi-Fi: сеть остаётся, но адрес другой
async function otherNetwork(fn) {
  shell('svc wifi disable')
  try {
    return await fn()
  } finally {
    shell('svc wifi enable')
  }
}

// --- ход проверки ---

function pickDevice() {
  const devices = adb(['devices']).split('\n').slice(1).map((line) => line.trim().split(/\s+/)).filter(([name, state]) => state === 'device')
  const asked = process.argv.includes('--on') ? process.argv[process.argv.indexOf('--on') + 1] : 'emulator-'
  const emulator = devices.find(([name]) => name.startsWith('emulator-') && name.startsWith(asked))
  if (emulator === undefined) throw new Error('Эмулятор не запущен')
  serial = emulator[0]
  return shell('getprop ro.build.version.release').trim()
}

function fresh(bootstrap) {
  shell('pm clear ' + APP)
  if (Number(shell('getprop ro.build.version.sdk')) >= 33) shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`)
  // Порог опоздания как у людей, а сеть своя
  shell(`run-as ${APP} sh -c 'mkdir -p files && cat > files/test.json'`, { input: JSON.stringify({ bootstrap }) })
}

async function main() {
  const android = pickDevice()
  console.log('Android ' + android + ', ' + serial)
  shots = path.join(shots, android)
  fs.rmSync(shots, { recursive: true, force: true })
  if (!process.argv.includes('--installed')) adb(['install', '-r', '-d', APK])

  const host = hostAddress()
  // Меньше четырёх узлов мало: по их ответам HyperDHT узнаёт, какой перед телефоном NAT
  const testnet = await createTestnet(8, { host })
  const bootstrap = testnet.bootstrap.map(({ port }) => ({ host, port }))
  const root = h.tmpRoot('android')
  const computer = fakePhone(root, { bootstrap, deviceName: 'Компьютер' })
  const ok = (reply) => {
    if (!reply.ok) throw new Error(reply.error)
    return reply.result
  }
  const pc = async (method, params) => ok(await computer.ask('request', method, params))
  const feed = async (id) => (await pc('feed.read', { id })).entries

  try {
    await computer.host.start()
    ok(await computer.ask('setup', 'create'))
    await pc('profile.rename', { name: 'Барсик' })

    step('1. Первый запуск')
    fresh(bootstrap)
    open()
    check('окно предлагает создать личность или подключиться к своей', (await see('setup-create', 60000)) !== null)
    shot('1-запуск')
    await tap('setup-create')
    check('открылся список чатов', (await see('chats', 30000)) !== null)
    shot('2-чатов-нет')
    await tap('settings-button')
    const address = (await need('my-address')).text
    check('в настройках свой адрес', /^[a-z0-9]{52}$/.test(address), address)
    shot('3-настройки')
    await back()

    step('2. Чат с компьютером')
    const chat = await pc('chats.create', { address })
    const invite = await pc('chats.invite', { id: chat.id })
    await tap('add-button')
    shot('4-плюс')
    await tap('join-button')
    await type('join-invite', invite)
    await tap('join-submit')
    check('по приглашению открылся чат', (await see('chat', 60000)) !== null)
    check('чат заработал: есть строка ввода', (await see('message-input', 60000)) !== null)
    check('в шапке имя собеседника', (await see({ id: 'chat-header', text: '' }, 1000)) !== null && (await see({ text: 'Барсик' }, 30000)) !== null)

    await pc('msg.send', { id: chat.id, text: 'Привет, телефон 🐈' })
    check('сообщение с компьютера видно в ленте', (await see({ text: 'Привет, телефон' }, 40000)) !== null)
    await type('message-input', 'Hello from the phone')
    await tap('send')
    check('ответ с телефона дошёл до компьютера', await h.until(async () => (await feed(chat.id)).some((one) => one.text === 'Hello from the phone'), 40000))
    check('компьютер узнал, что его сообщение прочитано', await h.until(async () => (await feed(chat.id)).find((one) => one.text.startsWith('Привет')).read !== null, 20000))
    shot('5-переписка')

    await part(3, 'Что умеет сообщение', async () => {
      const find = async (text) => (await feed(chat.id)).find((one) => one.text === text)
      const hello = await find('Hello from the phone')
      await pc('msg.react', { id: chat.id, pos: hello.pos, cat: 'love', on: true })
      check('реакция с компьютера видна у сообщения', (await see('reaction', 20000)) !== null)
      await hold({ text: 'Привет, телефон' })
      check('долгое нажатие открывает меню', (await see('message-menu')) !== null)
      shot('6-меню')
      await tap('react-like')
      check('реакция с телефона дошла', await h.until(async () => (await feed(chat.id)).find((one) => one.text.startsWith('Привет')).reactions.some((one) => one.cat === 'like'), 20000))
      await hold({ text: 'Привет, телефон' })
      await tap('menu-reply')
      check('над строкой ввода видно, на что ответ', (await see('target-cancel')) !== null)
      await type('message-input', 'An answer')
      await tap('send')
      check('ответ дошёл вместе с цитатой', await h.until(async () => { const one = await find('An answer'); return one !== undefined && one.reply !== null && one.reply.text.startsWith('Привет') }, 20000))
      await hold({ id: 'message-text', text: 'An answer' })
      await tap('menu-edit')
      await type('message-input', ' edited')
      await tap('send')
      check('правка дошла', await h.until(async () => (await find('An answer edited')) !== undefined, 20000))
      await tap('stickers-button')
      check('панель стикеров открылась', (await see('stickers')) !== null)
      shot('7-стикеры')
      await tap('sticker-hello')
      check('стикер дошёл', await h.until(async () => (await feed(chat.id)).length === 4, 20000))
      await back()
      check('«Назад» закрывает стикеры, чат остаётся', (await gone('stickers', 5000)) && (await see('message-input')) !== null)
      await hold({ id: 'message-text', text: 'An answer edited' })
      await tap('menu-remove')
      await tap('remove-all')
      check('удалённое у всех исчезло и на компьютере', await h.until(async () => (await find('An answer edited')) === undefined, 20000))
      shot('8-лента')

      const raw = (method, params) => computer.host.call(method, { id: chat.id, ...params })
      await pc('msg.send', { id: chat.id, text: LONG })
      await raw('picture.send', { data: fs.readFileSync(path.join(ROOT, 'mobile', 'assets', 'icon.png'), 'base64'), mime: 'image/png', width: 1024, height: 1024, text: '' })
      await raw('picture.send', { data: fs.readFileSync(path.join(ROOT, 'mobile', 'assets', 'icon.png'), 'base64'), mime: 'image/png', width: 1024, height: 1024, text: 'Вот он какой' })
      await raw('file.sendBytes', { data: Buffer.from('просто текст').toString('base64'), name: 'Отчёт за год.txt', mime: 'text/plain' })
      await raw('voice.send', { data: Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(4000, 7)]).toString('base64'), mime: 'audio/webm', duration: 7000, wave: [1, 5, 9] })
      await pc('msg.send', { id: chat.id, text: '🐈🐟' })
      await pc('msg.send', { id: chat.id, text: 'На этом всё' })
      check('пришло много подряд: лента стоит на последнем', (await see({ text: 'На этом всё' }, 30000)) !== null)
      await h.sleep(1500)
      shot('8а-вложения')
      check('голосовое, файл и картинка видны в ленте', (await reach({ text: 'Голосовое сообщение' })) !== null && (await reach({ text: 'Отчёт за год.txt' })) !== null && (await reach({ text: 'Вот он какой' })) !== null && (await reach('message-picture')) !== null)
      await tap('message-picture')
      check('картинка открывается во весь экран', (await see('picture-view')) !== null)
      await h.sleep(700)
      shot('8б-картинка')
      await back()
      await reach({ text: 'Манул, он же' })
      await pc('msg.send', { id: chat.id, text: 'Пока вы читали' })
      await h.sleep(2500)
      check('читают раннее — новое ленту не двигает', (await see({ text: 'Манул, он же' }, 1000)) !== null && (await see({ text: 'К последним сообщениям' }, 1000)) !== null)
      shot('8б-длинное')
      await tap({ text: 'К последним сообщениям' })
      check('кнопка возвращает к последнему', (await see({ text: 'Пока вы читали' }, 5000)) !== null)
      shell('cmd uimode night yes')
      await h.sleep(2000)
      shot('8в-тёмная')
      shell('cmd uimode night no')
      // Сменился размер шрифта — Android пересоздаёт окно, и Kot открывается со списка чатов
      shell('settings put system font_scale 1.5')
      await h.sleep(3000)
      await tap({ text: 'Барсик' })
      await see('message-text')
      await h.sleep(1000)
      shot('8г-крупный-шрифт')
      shell('settings put system font_scale 1.0')
      await h.sleep(3000)
      await tap({ text: 'Барсик' })
      check('после смены размера шрифта переписка на месте', (await see({ text: 'Пока вы читали' })) !== null)
    })

    await part(4, 'Группа', async () => {
      const group = await pc('groups.create', { title: 'Дачные коты', people: [address] })
      await back()
      check('приглашение в группу видно в списке', (await see({ text: 'Дачные коты' }, 30000)) !== null)
      await tap({ text: 'Дачные коты' })
      check('сначала спрашивают согласия', (await see('group-invite')) !== null && screen().every((one) => one.id !== 'message-input'))
      shot('9-приглашение')
      await tap('group-invite-yes')
      check('после согласия можно писать', (await see('message-input', 60000)) !== null)
      await pc('msg.send', { id: group.id, text: 'Всем рыбы' })
      check('сообщение группы пришло, автор назван', (await see({ text: 'Всем рыбы' }, 30000)) !== null && (await see({ text: 'Барсик' })) !== null)
      await tap('chat-header')
      check('в сведениях два участника', (await see('member')) !== null && screen().filter((one) => one.id === 'member').length === 2)
      shot('10-группа')
      await back()
      await back()
      check('в списке два чата', (await see('chats')) !== null && screen().filter((one) => one.id === 'chat-item').length === 2)
      shot('11-список')
    })

    await part(5, 'Поиск и настройки', async () => {
      await tap('search-button')
      await type('search', 'hello')
      check('поиск нашёл сообщение', (await see('found-message', 20000)) !== null)
      shot('11а-поиск')
      await tap('found-message')
      check('найденное открывается в переписке', (await see({ id: 'message-text', text: 'Hello from the phone' })) !== null)
      await back()
      check('«Назад» вернуло к найденному', (await see('found-message')) !== null)
      if (shell('dumpsys input_method').includes('mInputShown=true')) await back()
      await back()
      check('ещё «Назад» закрывает поиск, а не Kot', (await see('settings-button', 5000)) !== null)
      await tap('settings-button')
      await pick('open-profile')
      await type('profile-name', 'Pushok')
      key('BACK')
      await tap('profile-save')
      check('имя с телефона узнал компьютер', await h.until(async () => JSON.stringify(await pc('chats.list')).includes('Pushok'), 30000))
      shot('11б-профиль')
      await back()
      await pick('open-background')
      check('экран фоновой работы: связь включена', (await see('online-switch')) !== null)
      shot('11в-фон')
      await tap('online-switch')
      check('выключили — служба остановилась', await h.until(() => !service(), 10000))
      await tap('online-switch')
      check('включили — работает снова', await h.until(service, 10000))
      await back()
      for (const theme of ['manul', 'busya']) {
        await pick('open-look')
        await pick('theme-' + theme)
        await back()
        await back()
        await tap({ exact: 'Барсик' })
        await see('message-text')
        await h.sleep(1000)
        shot('11г-' + theme)
        await back()
        await tap('settings-button')
      }
      await pick('open-look')
      await tap('theme-system')
      await back()
      await back()
      // Повернули телефон: окно то же, набранное не теряется
      await tap({ exact: 'Барсик' })
      await type('message-input', 'half a word')
      key('BACK')
      shell('settings put system accelerometer_rotation 0')
      shell('settings put system user_rotation 1')
      await h.sleep(2500)
      check('телефон повернули — набранное на месте', (await see({ id: 'message-input', text: 'half a word' })) !== null)
      shot('11д-набок')
      shell('settings put system user_rotation 0')
      await h.sleep(2500)
      await tap('send')
      await back()
    })

    await part(6, 'Работа в фоне', async () => {
      check('служба «Kot на связи» работает', service())
      key('HOME')
      await h.sleep(1500)
      await pc('msg.send', { id: chat.id, text: 'Ты где?' })
      check('о сообщении сказало уведомление', await h.until(() => notices().some((one) => one.title === 'Барсик' && one.text === 'Ты где?'), 30000), JSON.stringify(notices()))
      shell('cmd statusbar expand-notifications')
      await h.sleep(3000)
      shot('12-уведомление')
      await tap({ text: 'Ты где?' })
      check('нажатие на уведомление открыло чат', (await see({ id: 'message-text', text: 'Ты где?' }, 20000)) !== null)
      check('прочитано — уведомление ушло', await h.until(() => !notices().some((one) => one.text === 'Ты где?'), 10000))
      check('сеть сменилась: вместо Wi-Fi мобильная, сообщение приходит', await otherNetwork(async () => {
        await h.sleep(6000)
        await pc('msg.send', { id: chat.id, text: 'С другой сети' })
        return (await see({ id: 'message-text', text: 'С другой сети' }, 60000)) !== null
      }))
      key('HOME')
      await h.sleep(1000)
      const task = (/Task\{\S+ #(\d+)[^\n]*kot\.messenger/.exec(shell('dumpsys activity activities')) || [])[1]
      shell('am stack remove ' + task, { quiet: true })
      await h.sleep(2000)
      check('Kot убрали из списка программ — служба работает', service())
      await pc('msg.send', { id: chat.id, text: 'Без окна' })
      check('сообщение пришло и без окна', await h.until(() => notices().some((one) => one.text === 'Без окна'), 40000), JSON.stringify(notices()))
      // Процесс убила система, и поднимается он, когда сети нет. Потом сеть появилась
      shell('svc wifi disable')
      shell('svc data disable')
      const pid = () => shell('pidof ' + APP, { quiet: true }).trim()
      const old = pid()
      // Android 10 не даёт этого run-as, зато в его эмуляторе есть su
      shell(`run-as ${APP} kill -9 ${old} 2>/dev/null || su 0 kill -9 ${old}`)
      check('процесс убит — Android запустил его снова', await h.until(() => pid() !== '' && pid() !== old && service(), 60000))
      await pc('msg.send', { id: chat.id, text: 'Пока связи не было' })
      await h.sleep(20000)
      shell('svc wifi enable')
      shell('svc data enable')
      check('сеть появилась — сообщение пришло', await h.until(() => notices().some((one) => one.text === 'Пока связи не было'), 120000), JSON.stringify(notices()))
      shell('dumpsys deviceidle whitelist +' + APP)
      shell('dumpsys battery unplug')
      shell('input keyevent KEYCODE_SLEEP')
      shell('dumpsys deviceidle force-idle')
      await pc('msg.send', { id: chat.id, text: 'Ночью' })
      check('телефон лежит без дела: с разрешением сообщение приходит', await h.until(() => notices().some((one) => one.text === 'Ночью'), 60000), JSON.stringify(notices()))
      shell('dumpsys deviceidle unforce')
      shell('dumpsys battery reset')
      shell('input keyevent KEYCODE_WAKEUP')
      shell('wm dismiss-keyguard')
      await h.sleep(1000)
      open()
      check('окно открылось снова, переписка на месте', (await see({ text: 'Ночью' }, 30000)) !== null)
    })

    await part(7, 'Телефон перезагрузили', async () => {
      adb(['reboot'])
      await h.sleep(5000)
      adb(['wait-for-device'])
      await h.until(() => shell('getprop sys.boot_completed', { quiet: true }).trim() === '1', 180000)
      check('Kot запустился сам', await h.until(service, 120000))
      await pc('msg.send', { id: chat.id, text: 'С добрым утром' })
      check('сообщение пришло, окно не открывали', await h.until(() => notices().some((one) => one.text === 'С добрым утром'), 90000), JSON.stringify(notices()))
      shell('input keyevent KEYCODE_WAKEUP')
      shell('wm dismiss-keyguard')
      await h.sleep(3000)
      open()
      check('переписка открывается', (await see({ text: 'С добрым утром' }, 60000)) !== null)
    })

    await part(8, 'Код-пароль', async () => {
      if (screen().some((one) => one.id === 'chat')) await back()
      await tap('settings-button')
      await pick('open-passcode')
      await type('passcode-new', '2580')
      await type('passcode-repeat', '2580')
      key('BACK')
      await tap('passcode-submit')
      check('код включён', (await see('passcode-on', 30000)) !== null)
      shot('13-код')
      await back()
      await back()
      await tap('lock-button')
      check('замок закрыл Kot: чатов не видно', (await see('unlock-input')) !== null && screen().every((one) => one.id !== 'chat-item'))
      shot('14-замок')
      key('HOME')
      await pc('msg.send', { id: chat.id, text: 'Тайна' })
      check('уведомление запертого Kot не говорит, кто и что', await h.until(() => notices().some((one) => one.title === 'Kot' && !/На связи|на связи/.test(one.title)), 30000) && notices().every((one) => !one.text.includes('Тайна') && one.title !== 'Барсик'), JSON.stringify(notices()))
      shell('am force-stop ' + APP)
      open()
      check('после перезапуска нужен код', (await see('unlock-input', 60000)) !== null)
      await type('unlock-input', '1111')
      await tap('unlock-submit')
      check('неверный код не подходит', (await see('unlock-error', 30000)) !== null)
      await type('unlock-input', '2580')
      await tap('unlock-submit')
      check('верный открывает, чаты на месте', (await see('chat-item', 60000)) !== null)
    })

    await part(9, 'Телефон — второе устройство', async () => {
      fresh(bootstrap)
      open()
      await tap('setup-pair', 60000)
      const request = (await need('pair-request', 30000)).text
      const response = await pc('devices.attest', { request })
      shot('15-подключение')
      await type('pair-response', response)
      key('BACK')
      await h.sleep(500)
      await tap('pair-submit')
      check('телефон вошёл под той же личностью', (await see('chats', 60000)) !== null)
      const count = (await pc('chats.list')).length
      check('чаты компьютера пришли', await h.until(() => screen().filter((one) => one.id === 'chat-item').length === count, 120000))
      await tap({ id: 'chat-item', text: '' })
      check('у компьютера в списке два устройства', await h.until(async () => (await pc('devices.list')).devices.length === 2, 30000))
      shot('16-второе')
    })
  } finally {
    await computer.host.close().catch(() => {})
    await testnet.destroy().catch(() => {})
  }
}

main()
  .catch((err) => {
    failed.push('проверка не дошла до конца')
    console.error('\n' + err.stack)
  })
  .then(() => {
    console.log('\nИтог: ' + (failed.length === 0 ? 'все проверки прошли, ' + passed : 'не прошло ' + failed.length + ' из ' + (passed + failed.length)))
    process.exit(failed.length === 0 ? 0 : 1)
  })
