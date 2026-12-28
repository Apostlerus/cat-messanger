// Проверка Kot для Android на виртуальном телефоне: экраны, переписка с Kot на компьютере, работа в фоне, замок.
//
//   node scripts/node22.js scripts/android.js test 0.99.0   сборки для проверок: out/android/Kot-test.apk и та же
//                                                      с версией 0.99.0, Kot-test-next.apk — на неё Kot обновляется в части 15
//   node scripts/node22.js scripts/androidtest.js      установить её и пройти по экранам
//     --installed       не устанавливать: взять то, что уже стоит
//     --on emulator-N   какой эмулятор, если запущено несколько
//     --only 4,7        только эти части (первые две идут всегда); 14 — большой файл и настоящая запись — идёт только так,
//                       и эмулятор для неё нужен с -no-audio
//                       11 (второе устройство), 12 («Сохранённые») и 31 (пароли в них) идут тоже только так и отдельно от 15, 16, 17, 21 и 23
//                       15 меняет стоящий Kot на другую версию и потому идёт последней; 16 (ссылки), 17 (свои гифки) и 18 (упоминания) — перед ней
//                       22 — звонки с двумя окнами Kot на этом компьютере: до неё нужен npm run build
//                       25 — новогоднее оформление: переставляет часы эмулятора и возвращает их; кусками — KOT_NEWYEAR=look,lock,night
//                       26–30 (несколько фото сразу, «Поделиться» в Kot, картинка под пальцами и аватарка, вкладки) — androidphotos.js;
//                       27, 28 и 30 можно кусками, например KOT_PIECES=many,lock; у 32 отдельно идёт KOT_PIECES=flood —
//                       сообщения из тысяч смайликов и ссылок
//                       32–37 (эмодзи; поиск в чате, прочитавшие и реакции; свои устройства; фон, звуки, что нового;
//                       рисование; всё это крупным шрифтом и на боку) — androidsame.js
//     --scene           эмулятор запущен с -camera-back virtualscene: в части 13 QR-код вешают на стену нарисованной
//                       комнаты, и Kot читает его камерой. Без этого проверяется только, что вид с камеры открылся
//
// Нужен запущенный эмулятор (scripts/android.js run emulator -avd …). Настоящих телефонов проверка не трогает: в начале она стирает данные Kot.
// Сеть своя: узлы DHT работают на этом компьютере. Нажатия и набор — через adb, что на экране — через uiautomator.
const { spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const zlib = require('zlib')
const { createHash } = require('crypto')
const jsQR = require('jsqr')
const qrcode = require('qrcode-generator')
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const electron = require('electron') // из Node это путь к electron.exe
const h = require('../test/helpers')
const Messenger = require('../core/messenger')
const { phone: fakePhone } = require('../test/fakephone')
const { Publisher } = require('./release/publisher')
const calls = require('./androidcalls')
const photos = require('./androidphotos')
const same = require('./androidsame')
const { KEYTOOL, ALIAS } = require('./release/apkkey')

const ROOT = path.join(__dirname, '..')
const ADB = path.join(process.env.KOT_ANDROID || 'F:\\android', 'sdk', 'platform-tools', 'adb.exe')
const APK = path.join(ROOT, 'out', 'android', 'Kot-test.apk')
const NEXT = path.join(ROOT, 'out', 'android', 'Kot-test-next.apk')
// Снимки экрана; своя папка у каждой версии Android
let shots = path.join(ROOT, '.data', 'android')
const APP = 'kot.messenger'

let serial = null
// Что не влезает в одну строку: время встаёт в конце последней
const LONG = 'Манул, он же палласов кот, размером с домашнюю кошку, а шерсть у него самая густая среди кошачьих: до девяти тысяч волосков на квадратный сантиметр.\n\nБегает он плохо и от опасности прячется.'

// Настоящие страницы для превью ссылок (часть 16): свой сайт с https проверке взять неоткуда, а другого Kot не загружает.
// Берётся первая, которая открылась. pictures — откуда у неё картинка, title — что должно быть в заголовке
const PAGES = [
  { page: 'en.wikipedia.org/wiki/Cat', pictures: 'upload.wikimedia.org', title: /Cat/ },
  { page: 'github.com/electron/electron', pictures: 'opengraph.githubassets.com', title: /electron/ }
]
// Картинка для карточки: кружок с глазами, JPEG 96 × 96
const FACE = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCABgAGADASIAAhEBAxEB/8QAGQABAAMBAQAAAAAAAAAAAAAAAAIEBQMB/8QALRAAAgIBAgQDBwUAAAAAAAAAAAECAxEEBSExUWESIkETFDJxgZGhIzNCcsH/xAAYAQEBAQEBAAAAAAAAAAAAAAAAAwQBAv/EAB4RAQEAAgICAwAAAAAAAAAAAAABAxECMRIiIUFC/9oADAMBAAIRAxEAPwC0ADYxAAAAAAAAAAAAAAAAABKMZTeIptgRBeq0kY8Z+Z9PQ7xjGKxFJLsiNzSdLTDb2ygarSksNJrozjZpYT4x8r7chM0+3bhv0oAnZXKuWJLHfqQLS7Rs0AAOAAA9SbeFxZoUVKqGObfNlXRwUrctcIrP1L5nzcvy04eP6AYe87tdRqPd9P5HDDlJpPOVyX3O2ybnZq3Ki/zWRXiU0sZWfX7kdLtYGdvO4S0NMVWv1LMqLfKOPX8mftm86iWqjVqX7SNjUU0knF/QaG9bWrYOL+/QzpxcJOL5o1CnroJSjNLnwZXFy1dI5uO5tVABpZQAAW9B/P6f6WyjopYtcc/EvyXjJlns14r6snddnert9vRKMbHwmpN4fc6bTta0KlZZJSuksZjySNIHjaqlum3x19KWfDZDLg/T5Mo7dscqNQrtTOMvA04xg3z7m2BsCvrf2V/YsFTXS+GGe7R6xz2ieS+tVAAbGMAAHqbi01zXE0qrFbDxLh1RmE67JVPMX811J5OHlFMfPxrTBxq1ELOGfDLozsZbLO2uWXoAOdl8K/ifHouYkt6LZO0pzUIOUuSM2ybsm5P1JW3StfHgvRHM1Y+Hj81lyc/L4gACiQAAAAAEoznFYjKSXZkQBJ2TksOcmujZEAOgADgAAP/Z'

const failed = []
let passed = 0

function adb(args, { input, binary = false, quiet = false, timeout = args[0] === 'exec-out' ? 30000 : undefined } = {}) {
  const run = () => spawnSync(ADB, [...(serial === null ? [] : ['-s', serial]), ...args], { input, timeout, maxBuffer: 64 * 1024 * 1024 })
  let result = run()
  // Сервер adb один на все эмуляторы, и когда проверок сразу несколько, вызов изредка до него не достучится.
  // Телефон такой команды не получил: её можно повторить. А снимок экрана или файл (exec-out) изредка не отдаётся
  // вовсе: его читают заново, на телефоне от этого ничего не меняется
  const again = () => (args[0] === 'exec-out' && result.error?.code === 'ETIMEDOUT') || (result.status !== 0 && String(result.stderr).includes('cannot connect to daemon'))
  for (let i = 0; i < 3 && again(); i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000)
    result = run()
  }
  if (result.error && !(quiet && result.error.code === 'ETIMEDOUT')) throw result.error
  if (result.status !== 0 && !quiet) throw new Error('adb ' + args.slice(0, 4).join(' ') + ': ' + String(result.stderr || result.stdout).trim())
  return binary ? result.stdout : String(result.stdout)
}
const shell = (command, options) => adb(['shell', command], options)

const step = (title) => console.log('\n' + title)
// Часть проверки. С --only 7 или --only 4,7 идут только названные: первые две нужны всем остальным
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',').map(Number) : null
// Части 11, 12 и 31 делают телефон вторым устройством Барсика. Чата с ним самим там уже нет, а частям из WITH_PEER он нужен
const SECOND = [11, 12, 31]
const WITH_PEER = [15, 16, 17, 21, 23]
async function part(number, title, run) {
  if (only === null ? SECOND.includes(number) : !only.includes(number)) return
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

const UNESCAPE = { '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' }
// Эмодзи и перенос строки система пишет числом: &#128570;
const plain = (text) => text.replace(/&(?:quot|apos|lt|gt|amp|#(\d+));/g, (code, point) => (point === undefined ? UNESCAPE[code] : String.fromCodePoint(Number(point))))

// Пока на экране идут часы или снег, uiautomator не отвечает: он ждёт секунду тишины. Для таких экранов свой читатель
// (ScreenDump.java). on = false — снова uiautomator
let quick = false
function reader(on) {
  quick = on
  if (on) tools()
}
// Одним или двумя пальцами: Fingers.java
function fingers(...args) {
  tools()
  return shell(TOOLS + 'Fingers ' + args.map((one) => (typeof one === 'number' ? Math.round(one) : one)).join(' ')).trim()
}
// То и другое собираем здесь же и кладём на эмулятор
const TOOLS = 'CLASSPATH=/system/framework/uiautomator.jar:/data/local/tmp/kot-reader.jar app_process /system/bin '
let built = false
function tools() {
  if (built) return
  const java = path.join(path.dirname(KEYTOOL), 'java.exe')
  const sdk = path.join(path.dirname(ADB), '..')
  const newest = (dir) => path.join(sdk, dir, fs.readdirSync(path.join(sdk, dir)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop())
  const out = path.join(ROOT, '.data', 'android', 'reader-' + serial)
  const library = path.join(newest('platforms'), 'android.jar')
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const run = (command, args) => {
    const { status, stdout, stderr } = spawnSync(command, args, { encoding: 'utf8' })
    if (status !== 0) throw new Error(path.basename(command) + ': ' + stdout + stderr)
  }
  run(path.join(path.dirname(KEYTOOL), 'javac.exe'), ['-encoding', 'UTF-8', '-nowarn', '-source', '11', '-target', '11', '-cp', library, '-d', out, path.join(__dirname, 'ScreenDump.java'), path.join(__dirname, 'Fingers.java')])
  const classes = fs.readdirSync(out).filter((name) => name.endsWith('.class')).map((name) => path.join(out, name))
  run(java, ['-cp', path.join(newest('build-tools'), 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--min-api', '29', '--lib', library, '--output', path.join(out, 'reader.jar'), ...classes])
  adb(['push', path.join(out, 'reader.jar'), '/data/local/tmp/kot-reader.jar'])
  built = true
}

// На каком боку лежит телефон, см. turn(). uiautomator в Android 10 обрезает всё по ширине экрана без кнопок, даже когда
// они слева: полосы справа, такой же широкой, как они, для него нет. Поэтому на правом боку экран читает ScreenDump.java,
// он называет места как есть
let lying = 0
const cuts = () => lying === 3 && apiLevel() < 30

// Всё, что сейчас на экране: { id, text, desc, box, enabled, checked, selected }
function screen() {
  const xml = shell(quick || cuts() ? TOOLS + 'ScreenDump 2>/dev/null' : 'rm -f /sdcard/kot-ui.xml; uiautomator dump /sdcard/kot-ui.xml >/dev/null 2>&1; cat /sdcard/kot-ui.xml', { quiet: true })
  const nodes = [...xml.matchAll(/<node ([^>]*)>/g)].map(([, attrs]) => {
    const of = (name) => plain((new RegExp(' ' + name + '="([^"]*)"').exec(' ' + attrs) || ['', ''])[1])
    const box = (/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(of('bounds')) || [0, 0, 0, 0, 0]).slice(1).map(Number)
    return { id: of('resource-id'), text: of('text'), desc: of('content-desc'), box, enabled: of('enabled') === 'true', checked: of('checked') === 'true', selected: of('selected') === 'true' }
  })
  // Занятый компьютер: у эмулятора не успевают ответить сама система или домашний экран, и их окно встаёт поверх Kot.
  // Про Kot такое окно значило бы ошибку
  const wait = nodes.find((one) => one.id === 'android:id/aerr_wait')
  if (wait !== undefined && !nodes.some((one) => /^Kot /.test(one.text))) {
    shell('input tap ' + middle(wait).join(' '))
    return []
  }
  return nodes
}

const matches = (node, what) => (typeof what === 'string' ? node.id === what : (what.id === undefined || node.id === what.id) && (what.desc === undefined || node.desc === what.desc) && (what.exact === undefined || node.text === what.exact) && (what.text === undefined || node.text.includes(what.text) || node.desc.includes(what.text)))
const visible = (node) => node.box[2] > node.box[0] && node.box[3] > node.box[1]

// Ждёт, пока на экране появится нужное: по testID или { id, text, exact, desc }, где exact — надпись целиком, а desc —
// описание для незрячих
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
// Ждёт то, что появится первым
async function either(list, ms) {
  const till = Date.now() + ms
  for (;;) {
    const nodes = screen()
    for (const what of list) {
      const node = nodes.find((one) => matches(one, what) && visible(one))
      if (node !== undefined) return node
    }
    if (Date.now() > till) return null
    await h.sleep(300)
  }
}
const middle = (node) => [Math.round((node.box[0] + node.box[2]) / 2), Math.round((node.box[1] + node.box[3]) / 2)]
// Стоят ли на экране сверху вниз ровно в этом порядке
function inOrder(ids) {
  const nodes = screen()
  const tops = ids.map((id) => (nodes.find((one) => one.id === id && visible(one)) || { box: [0, -1] }).box[1])
  return tops.every((top, i) => top >= 0 && (i === 0 || top > tops[i - 1]))
}
// Надписи, которые налезли друг на друга, и те, что вышли за край экрана: так бывает с крупным шрифтом. В переписке
// время стоит поверх текста нарочно, её этим не проверить
function squeezed() {
  const [width, height] = shown()
  const words = screen().filter((one) => one.text !== '' && visible(one))
  const name = (one) => JSON.stringify(one.text.slice(0, 24))
  const out = words.filter(({ box }) => box[0] < 0 || box[2] > width || box[1] < 0).map(name)
  words.forEach((a, i) =>
    words.slice(i + 1).forEach((b) => {
      const wide = Math.min(a.box[2], b.box[2], width) - Math.max(a.box[0], b.box[0])
      const tall = Math.min(a.box[3], b.box[3], height) - Math.max(a.box[1], b.box[1])
      if (wide > 4 && tall > 4) out.push(name(a) + ' и ' + name(b))
    })
  )
  return out
}

async function need(what, ms) {
  const node = await see(what, ms)
  if (node === null) {
    shot('нет-' + (typeof what === 'string' ? what : what.id || 'текста'))
    throw new Error('На экране нет: ' + JSON.stringify(what))
  }
  return node
}
// Версия Android так, как её считает система: 29 — десятая, 36 — шестнадцатая
let version = null
const apiLevel = () => (version ??= Number(shell('getprop ro.build.version.sdk')))
// Настройки открывает кнопка в шапке, и там же всплывают уведомления: пока такое закрывается, нажатие достаётся ему.
// Кому оно досталось, Android с 11-го пишет в журнал событий. Не Kot — нажимаем ещё раз
// Android 10 об этом молчит, там видно только, что настройки не открылись
const tookByNotice = async () => (apiLevel() < 30 ? !(await gone('settings-button', 4000)) : /Interaction with: \[\w+ NotificationShade/.test(shell('logcat -b events -d -s input_interaction | tail -1', { quiet: true })))
async function tap(what, ms) {
  for (let i = 0; i < 4; i++) {
    const [x, y] = middle(await need(what, ms))
    shell(`input tap ${x} ${y}`)
    await h.sleep(350)
    if (what !== 'settings-button' || !(await tookByNotice())) return
    await h.sleep(1000)
  }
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
  const [width, height] = shown()
  for (let i = 0; i < 5; i++) {
    const node = await see(id, i === 0 ? 3000 : 500)
    if (node !== null && middle(node)[1] < height * 0.88) break
    shell(`input swipe ${width / 2} ${Math.round(height * 0.75)} ${width / 2} ${Math.round(height * 0.4)} 400`)
    await h.sleep(600)
  }
  await tap(id)
}
// Клавиатура на экране. Выезжает она не сразу, а на занятом эмуляторе и через несколько секунд: до этого кнопки рядом с
// полем стоят на прежнем месте, и нажатие по нему достанется уже ей
const keyboard = () => h.until(() => shell('dumpsys window InputMethod', { quiet: true }).includes('isVisible=true'), 10000)
// Набирает латиницу и знаки: другого input не умеет
// Длинную строку (приглашение, ответ на связку) сверяет с полем: на только что запущенном эмуляторе adb иногда теряет
// знаки. Тогда стирает набранное и набирает снова
async function type(what, text) {
  for (let attempt = 1; ; attempt++) {
    const part = attempt === 1 ? 100 : 25 // не вышло сразу — кусками покороче: эмулятор занят
    await tap(what)
    await keyboard()
    for (let at = 0; at < text.length; at += part) shell("input text '" + text.slice(at, at + part).replace(/ /g, '%s').replace(/'/g, "'\\''") + "'")
    await h.sleep(300)
    if (text.length < 40) return
    const now = (await need(what)).text
    if (now === text) return
    if (attempt === 6) throw new Error('эмулятор теряет набранные знаки: ' + JSON.stringify(what))
    shell('input keyevent KEYCODE_MOVE_END')
    shell('input keyevent ' + new Array(now.length + 4).fill('KEYCODE_DEL').join(' '))
    await h.sleep(300)
  }
}
const key = (name) => shell('input keyevent KEYCODE_' + name)
async function back() {
  key('BACK')
  await h.sleep(500)
}
// Сколько точек экрана в одной точке вёрстки
const density = () => Number((/density: (\d+)/.exec(shell('wm density')) || [0, 420])[1]) / 160
// Размер экрана так, как он сейчас повёрнут
const shown = () => / cur=(\d+)x(\d+)/.exec(shell('dumpsys window displays')).slice(1).map(Number)
// Повернуть телефон: 0 — стоит, 1 — лежит на левом боку, 3 — на правом. Сразу после смены шрифта Android 10 поворот
// теряет, между ними нужна пауза
async function turn(side) {
  shell('settings put system accelerometer_rotation 0')
  shell('settings put system user_rotation ' + side)
  const turned = await h.until(() => shown()[0] > shown()[1] === (side % 2 === 1), 10000)
  if (!turned) check('телефон повернулся: ' + (side === 0 ? 'стоит' : 'на боку'), false, shown().join('×'))
  lying = side
  if (cuts()) tools()
  await h.sleep(2000)
}
// Где на экране кнопки Android: [слева, сверху, справа, снизу]. Когда телефон лежит, они встают сбоку
function systemBar() {
  if (apiLevel() >= 30) {
    const frame = /InsetsSource id=\S+ type=navigationBars frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(shell('dumpsys window'))
    return frame === null ? [0, 0, 0, 0] : frame.slice(1).map(Number)
  }
  // Android 10: окно кнопок выше самой полоски для жестов, поэтому берём то, что он оставляет программам
  const [width, height] = shown()
  const [left, , right, bottom] = /mStableFullscreen=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(shell('dumpsys window displays')).slice(1).map(Number)
  if (bottom < height) return [0, bottom, width, height]
  if (right < width) return [right, 0, width, height]
  return [0, 0, left, height]
}
// Чем управляют телефоном: three — три кнопки, иначе полоска для жестов. Говорит, что стояло раньше
function buttons(three) {
  const before = shell('settings get secure navigation_mode').trim() === '0'
  shell('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.' + (three ? 'threebutton' : 'gestural'), { quiet: true })
  return before
}
// Что из этого стоит под кнопками Android, за краем экрана или вовсе не показано. Ищет по testID или, как see(), по надписи
function covered(ids) {
  const [width, height] = shown()
  const bar = systemBar()
  const nodes = screen()
  return ids.filter((id) => {
    const node = nodes.find((one) => matches(one, id) && visible(one))
    if (node === undefined) return true
    const [left, top, right, bottom] = node.box
    const under = Math.min(right, bar[2]) - Math.max(left, bar[0]) > 4 && Math.min(bottom, bar[3]) - Math.max(top, bar[1]) > 4
    return under || left < 0 || top < 0 || right > width || bottom > height
  })
}
// То же проверкой: место — где это на экране, словами
const whole = (place, ids) => {
  const lost = covered(ids)
  check(place + ': всё видно, и Android ничего не закрывает', lost.length === 0, lost.join(', ') + ' кнопки Android: ' + systemBar())
}
const tidy = (place) => {
  const bad = squeezed()
  check(place + ': надписи не налезают друг на друга', bad.length === 0, bad.join('; '))
}
// Плитки в сетке одной ширины: уже бывает только та, которую срезал край
const even = (place, id) => {
  const sides = screen().filter((one) => one.id === id && visible(one)).map(({ box }) => box[2] - box[0])
  check(place + ': плитки у края целые', sides.length > 0 && Math.max(...sides) - Math.min(...sides) <= 2, [...new Set(sides)].join(', '))
}
// Листает список чатов, пока нужное не встанет выше кнопки «+». Полосы с просьбами стоят в начале списка: при крупном
// шрифте и на боку чаты начинаются ниже края экрана
async function roll(what, swipes = 8) {
  const [width, height] = shown()
  for (let i = 0; ; i++) {
    const node = screen().find((one) => matches(one, what) && visible(one))
    if (node !== undefined && (middle(node)[1] < height * 0.75 || i === swipes)) return node
    if (i === swipes) return null
    shell(`input swipe ${Math.round(width / 3)} ${Math.round(height * 0.75)} ${Math.round(width / 3)} ${Math.round(height * 0.5)} 400`)
    await h.sleep(700)
  }
}
// Листает экран к концу (или к началу: up). Если всё помещается, ничего не сдвинется
async function scroll(up = false) {
  const [width, height] = shown()
  const [from, to] = up ? [0.35, 0.8] : [0.75, 0.3]
  for (let i = 0; i < 2; i++) shell(`input swipe ${width / 2} ${Math.round(height * from)} ${width / 2} ${Math.round(height * to)} 300`)
  await h.sleep(500)
}
// Нажимает строку экрана, где бы она на нём ни стояла: на маленьком телефоне сначала листает к ней
async function reveal(what) {
  const node = await see(what, 1500)
  if (node !== null && middle(node)[1] < shown()[1] * 0.88) return tap(what)
  await scroll(true)
  await pick(what)
}
// Открывает панель участника группы. Список мог перестроиться между чтением экрана и нажатием: тогда нажимает снова
async function member(name) {
  for (let i = 0; i < 3; i++) {
    await reveal({ id: 'member', text: name })
    if ((await see('person-address', 5000)) !== null) return
  }
  throw new Error('Панель участника не открылась: ' + name)
}
// Убирает клавиатуру, если она открыта: на маленьком экране она закрывает кнопки под полем
async function lower() {
  if (shell('dumpsys input_method').includes('mInputShown=true')) await back()
}
const open = () => shell(`am start -W -n ${APP}/.MainActivity`)

function shot(name) {
  fs.mkdirSync(shots, { recursive: true })
  fs.writeFileSync(path.join(shots, name + '.png'), adb(['exec-out', 'screencap', '-p'], { binary: true }))
}

// Уведомления Kot: заголовок, текст и кнопки
const notices = () => {
  const text = shell('dumpsys notification --noredact')
  return text
    .split(/NotificationRecord\(/)
    .slice(1)
    .filter((part) => part.includes('pkg=' + APP))
    .map((part) => ({
      title: (/android\.title=String \((.*)\)/.exec(part) || [])[1] || '',
      text: (/android\.text=String \((.*)\)/.exec(part) || [])[1] || '',
      // Без звука и плашки: так его помечает Notices.kt
      silent: /groupKey=silent|groupKey=\S*g:silent|groupAlertBehavior=1/.test(part),
      buttons: [...part.matchAll(/\[\d\] "(.*)" -> /g)].map(([, text]) => text)
    }))
}

// Kot ли сейчас на экране
const topIsKot = () => /(mCurrentFocus|mFocusedApp)=.*kot\.messenger/.test(shell('dumpsys window | grep -E "mCurrentFocus"'))
async function toKot() {
  for (let i = 0; i < 4 && !topIsKot(); i++) await back()
  if (!topIsKot()) open()
  await need('chat')
}

// Чужие окна: выбор фото, камера и обзор файлов у каждой версии Android свои

// Снимок в галерее или в «Файлах»; null — нет такого. Крупным шрифтом или на боку подпись под плиткой уходит за край:
// тогда листает понемногу
async function inGallery(what) {
  const [width, height] = shown()
  for (let i = 0; i < 4; i++) {
    const node = await either(what, i === 0 ? 8000 : 2500)
    if (node !== null) return node
    shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * 0.75)} ${Math.round(width / 2)} ${Math.round(height * 0.45)} 400`)
    await h.sleep(800)
  }
  return null
}
// name — что выбрать. С Android 13 галерея имён не говорит: там берётся первое, то есть последнее по времени
async function choosePhoto(name) {
  const node = await inGallery([{ text: ' taken on' }, { text: name }])
  if (node === null) throw new Error('В галерее не видно ' + name + '. Чистый Android 10 помнит, что фотографий или видео нет, до перезагрузки: adb reboot')
  shell('input tap ' + middle(node).join(' '))
  await h.sleep(1000)
  const done = screen().find((one) => /^(Done|Add.*|Select)$/i.test(one.text) && visible(one))
  if (done !== undefined) shell('input tap ' + middle(done).join(' '))
}
// Открыть текст простой программой Android: из двух, что предлагает система
async function openWithViewer() {
  const node = await see({ text: 'HTML Viewer' }, 8000)
  if (node === null) return
  shell('input tap ' + middle(node).join(' '))
  await h.sleep(800)
  const once = screen().find((one) => /^just once$/i.test(one.text) && visible(one))
  if (once !== undefined) shell('input tap ' + middle(once).join(' '))
}
async function chooseFile(name) {
  const node = await either([{ text: name }, { text: 'Show roots' }], 20000)
  if (node === null) throw new Error('В обзоре файлов нет ' + name)
  if (node.desc === 'Show roots' && !node.text.includes(name)) {
    shell('input tap ' + middle(node).join(' '))
    await tap({ text: 'Downloads' })
  }
  await tap({ text: name })
}
// Сколько раз падала программа камеры. Android пишет это в журнал событий, а на экране после падения бывает и пусто
const cameraFalls = () => (shell('logcat -b events -d -s am_crash', { quiet: true }).match(/com\.android\.camera2/g) || []).length
// false — программа камеры упала сама, до снимка: так бывает у эмулятора Android 10. falls — сколько раз она падала прежде
async function takePhoto(falls) {
  await h.sleep(4000)
  shot('8ж-камера')
  if (cameraFalls() > falls) return false
  for (let i = 0; i < 6; i++) {
    const node = await either([{ id: 'android:id/aerr_close' }, { text: 'While using the app' }, { text: 'ONLY WHILE USING' }, { exact: 'ALLOW' }, { exact: 'Allow' }, { exact: 'NEXT' }, { id: 'com.android.camera2:id/shutter_button' }, { text: 'Shutter' }], 20000)
    if (node === null) throw new Error('Камера не открылась')
    shell('input tap ' + middle(node).join(' '))
    if (node.id === 'android:id/aerr_close') return false
    await h.sleep(3000)
    if (node.id.endsWith('shutter_button') || node.desc.includes('Shutter')) break
  }
  shot('8ж-снято')
  const done = await either([{ id: 'com.android.camera2:id/done_button' }, { text: 'Done' }], 15000)
  if (done === null) throw new Error('Снимок не подтвердить')
  shell('input tap ' + middle(done).join(' '))
  return true
}
// Ответ на вопрос Android о разрешении; false — он не спросил. Пока окно с вопросом выезжает, нажатие система
// отбрасывает, и вопрос остаётся на экране: тогда жмём ещё раз
async function answer(list, ms) {
  const asked = () => screen().filter((one) => /permission_message$/.test(one.id)).map((one) => one.text).join()
  let node = await either(list, ms)
  if (node === null) return false
  const about = asked()
  for (let i = 0; i < 4 && node !== null; i++) {
    shell('input tap ' + middle(node).join(' '))
    if (about === '' || (await h.until(() => asked() !== about, 3000))) break
    node = await either(list, 1000)
  }
  // Следом может прийти и второй вопрос
  await h.sleep(600)
  return true
}
const allow = (ms = 15000) => answer([{ text: 'While using the app' }, { text: 'Only while using' }, { exact: 'ALLOW' }, { exact: 'Allow' }], ms)
const refuse = (ms = 15000) => answer([{ text: 'Don’t allow' }, { text: "Don't allow" }, { exact: 'DENY' }, { exact: 'Deny' }], ms)

// Держит ли Kot связь: работает ли служба с постоянным уведомлением
const pid = () => shell('pidof ' + APP, { quiet: true }).trim()
// Android 10 не даёт этого run-as, зато в его эмуляторе есть su
const kill = (one) => shell(`run-as ${APP} kill -9 ${one} 2>/dev/null || su 0 kill -9 ${one}`)
// Держит ли служба процессор: on, off или ignored — глубокий сон Android эту просьбу не слушает
const awake = () => {
  const line = shell('dumpsys power').split('\n').find((one) => /PARTIAL_WAKE_LOCK\s+'kot:online'/.test(one))
  return line === undefined ? 'off' : /DISABLED/.test(line) ? 'ignored' : 'on'
}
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

// --- файлы телефона ---

// Образцы делает и чужое разбирает Chromium (scripts/androidmedia.js)
function media(...args) {
  // Своя папка у каждого эмулятора: на двух сразу Chromium мешал бы сам себе. Занятый компьютер изредка не даёт ему
  // начать вовсе, тогда пробуем ещё раз
  const own = '--user-data-dir=' + path.join(ROOT, '.data', 'android', 'electron-' + (serial ?? 'phone'))
  const run = () => spawnSync(electron, [path.join(__dirname, 'androidmedia.js'), ...args, own], { encoding: 'utf8', timeout: 60000 })
  let result = run()
  if (result.error?.code === 'ETIMEDOUT') result = run()
  if (result.status !== 0) throw new Error('androidmedia ' + args[0] + ': ' + (result.error ? result.error.message : result.stderr))
  return args[0] === 'make' ? null : JSON.parse(result.stdout)
}

// Снимок, каким его пишет камера: повёрнут (телефон держали стоя) и помнит, где сделан
function fromCamera(jpeg) {
  const entry = (tag, type, count, value) => {
    const out = Buffer.alloc(12)
    out.writeUInt16LE(tag, 0)
    out.writeUInt16LE(type, 2)
    out.writeUInt32LE(count, 4)
    if (Buffer.isBuffer(value)) value.copy(out, 8)
    else if (type === 3) out.writeUInt16LE(value, 8)
    else out.writeUInt32LE(value, 8)
    return out
  }
  const directory = (entries) => Buffer.concat([Buffer.from([entries.length, 0]), ...entries, Buffer.alloc(4)])
  const angle = (...parts) => Buffer.concat(parts.map((part) => { const out = Buffer.alloc(8); out.writeUInt32LE(part, 0); out.writeUInt32LE(1, 4); return out }))
  const maker = Buffer.from('KotCamera\0')
  const first = 8 + 2 + 3 * 12 + 4
  const gps = first + maker.length
  const places = gps + 2 + 4 * 12 + 4
  const tiff = Buffer.concat([
    Buffer.from('49492a0008000000', 'hex'),
    directory([entry(0x010f, 2, maker.length, first), entry(0x0112, 3, 1, 6), entry(0x8825, 4, 1, gps)]),
    maker,
    directory([entry(1, 2, 2, Buffer.from('N\0')), entry(2, 5, 3, places), entry(3, 2, 2, Buffer.from('E\0')), entry(4, 5, 3, places + 24)]),
    angle(55, 45, 8),
    angle(82, 55, 12)
  ])
  const head = Buffer.alloc(4)
  head.writeUInt16BE(0xffe1, 0)
  head.writeUInt16BE(tiff.length + 8, 2)
  return Buffer.concat([jpeg.subarray(0, 2), head, Buffer.from('Exif\0\0'), tiff, jpeg.subarray(2)])
}

// Точки экрана, по четыре байта
function points() {
  const raw = adb(['exec-out', 'screencap'], { binary: true })
  const width = raw.readUInt32LE(0)
  const height = raw.readUInt32LE(4)
  return { width, height, data: raw.subarray(raw.length - width * height * 4) }
}
// Цвет одной точки экрана
function pixel([x, y]) {
  const { width, data } = points()
  const at = (y * width + x) * 4
  return [...data.subarray(at, at + 3)]
}
// Надписи и кнопки, которые на экране есть, а не нарисованы: на их месте все точки одного цвета
function unpainted() {
  const nodes = screen().filter(({ text, desc, box: [left, top, right, bottom] }) => (text !== '' || desc !== '') && right > left && bottom > top)
  const { width, height, data } = points()
  const same = ({ box: [left, top, right, bottom] }) => {
    const first = data.readUInt32LE((top * width + left) * 4)
    for (let y = top; y < Math.min(bottom, height); y++) for (let x = left; x < right; x++) if (data.readUInt32LE((y * width + x) * 4) !== first) return false
    return true
  }
  return nodes.filter(same).map(({ text, desc }) => text || desc)
}

// QR-код: прочитать с точек; null — его нет. Адреса и приглашения в коде заглавные
function readQr({ width, height, data }) {
  const found = jsQR(new Uint8ClampedArray(data), width, height)
  return found === null ? null : /^[A-Z0-9]+$/.test(found.data) ? found.data.toLowerCase() : found.data
}
// Картинка PNG с кодом: клетка в 12 точек, белая рамка в 4 клетки
function qrPng(text) {
  const qr = qrcode(0, 'M')
  qr.addData(text.toUpperCase(), 'Alphanumeric')
  qr.make()
  const side = qr.getModuleCount() + 8
  const dark = (x, y) => x >= 4 && y >= 4 && x < side - 4 && y < side - 4 && qr.isDark(y - 4, x - 4)
  const rows = []
  for (let y = 0; y < side * 12; y++) {
    const row = Buffer.alloc(1 + side * 12, 255)
    row[0] = 0
    for (let x = 0; x < side * 12; x++) if (dark(Math.floor(x / 12), Math.floor(y / 12))) row[1 + x] = 0
    rows.push(row)
  }
  return png(side * 12, side * 12, 0, rows)
}
// Файл PNG из строк точек. kind — вид точки: 0 — яркость, 2 — три цвета, 6 — ещё и прозрачность
function png(width, height, kind, rows) {
  const chunk = (name, body) => {
    const named = Buffer.concat([Buffer.from(name), body])
    const out = Buffer.alloc(named.length + 8)
    out.writeUInt32BE(body.length, 0)
    named.copy(out, 4)
    out.writeUInt32BE(zlib.crc32(named), named.length + 4)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head[8] = 8
  head[9] = kind
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}
// Стикер для проверки: круг цвета color на прозрачном; solid — тот же круг на белом листе
function discPng(width, height, color, solid = false) {
  const rows = []
  const radius = Math.min(width, height) / 2.2
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4, solid ? 255 : 0)
    row[0] = 0
    for (let x = 0; x < width; x++) if ((x - width / 2) ** 2 + (y - height / 2) ** 2 < radius ** 2) row.set([...color, 255], 1 + x * 4)
    rows.push(row)
  }
  return png(width, height, 6, rows)
}

const STORE = '/storage/emulated/0/'
// Кладёт файл в общую память телефона и показывает его галерее
function put(bytes, to) {
  const from = path.join(os.tmpdir(), 'kot-android-' + process.pid)
  fs.writeFileSync(from, bytes)
  adb(['push', from, STORE + to])
  fs.rmSync(from)
  scan(to)
}
function scan(file) {
  if (apiLevel() >= 30) shell('content call --uri content://media --method scan_volume --arg external_primary')
  else shell(`am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d 'file://${STORE}${encodeURI(file)}'`)
}
const take = (from) => adb(['exec-out', `cat '${STORE}${from}'`], { binary: true })
const files = (folder) => shell(`ls '${STORE}${folder}' 2>/dev/null`, { quiet: true }).split('\n').map((name) => name.trim()).filter((name) => name !== '')

// --- ход проверки ---

function pickDevice() {
  const devices = adb(['devices']).split('\n').slice(1).map((line) => line.trim().split(/\s+/)).filter(([name, state]) => state === 'device')
  const asked = process.argv.includes('--on') ? process.argv[process.argv.indexOf('--on') + 1] : 'emulator-'
  const emulator = devices.find(([name]) => name.startsWith('emulator-') && name.startsWith(asked))
  if (emulator === undefined) throw new Error('Эмулятор не запущен')
  serial = emulator[0]
  return shell('getprop ro.build.version.release').trim()
}

// Чистый Kot. tone — вместо микрофона ровный звук: настоящий микрофон проверка не включает
function fresh(bootstrap) {
  shell('pm clear ' + APP)
  // Разрешение работать, пока телефон лежит, стирание данных не отнимает: оно осталось бы от прошлого прогона
  shell('dumpsys deviceidle whitelist -' + APP)
  if (apiLevel() >= 33) shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`)
  // День для Kot обычный, когда бы проверку ни запустили: новогоднее оформление смотрит часть 25
  shell(`run-as ${APP} sh -c 'mkdir -p shared_prefs && cat > shared_prefs/kot.xml'`, { input: `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n    <string name="kot.newyear">off</string>\n</map>\n` })
  // Порог опоздания как у людей, а сеть своя
  configure({ bootstrap, tone: 440 })
}

// Настройки для проверок, их читает только отладочная сборка (Testing.kt). Система в эмуляторе английская, а надписи
// проверка узнаёт по-русски: язык системы для Kot — русский, пока не сказано другое
const configure = (options) => shell(`run-as ${APP} sh -c 'mkdir -p files && cat > files/test.json'`, { input: JSON.stringify({ systemLanguage: 'ru', ...options }) })

async function main() {
  if (only !== null && only.some((one) => SECOND.includes(one)) && only.some((one) => WITH_PEER.includes(one))) {
    throw new Error('Части 11, 12 и 31 не идут в одном прогоне с ' + WITH_PEER.join(', ') + ': после них телефон — второе устройство, и чата с Барсиком на нём нет')
  }
  const android = pickDevice()
  console.log('Android ' + android + ', ' + serial)
  shots = path.join(shots, android)
  // Отдельные части могут идти сразу на нескольких эмуляторах с одним Android: чужие снимки не стираются
  if (only === null) fs.rmSync(shots, { recursive: true, force: true })
  if (!process.argv.includes('--installed')) adb(['install', '-r', '-d', APK])
  // Разрешение ставить приложения переживает и новую сборку, и очистку, а часть 15 смотрит, как Kot его просит. Менять его
  // надо здесь, до запуска: с переменой Android закрывает Kot
  shell(`appops set ${APP} REQUEST_INSTALL_PACKAGES default`)
  // Окно о чужой упавшей программе, оставшееся с прошлого раза, закрыло бы собой Kot. Сразу после загрузки телефона
  // команда, бывает, не возвращается: дольше её не ждём
  shell('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS', { quiet: true, timeout: 20000 })
  const left = screen().find((one) => one.id === 'android:id/aerr_close')
  if (left !== undefined) shell('input tap ' + middle(left).join(' '))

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
      check('пункты стоят как на компьютере: частое вверху, «Удалить…» последним', inOrder(['menu-reply', 'menu-copy', 'menu-keep', 'menu-remove']))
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
      check('панель смайликов открылась', (await see('stickers')) !== null)
      await tap('panel-stickers')
      await need('sticker-hello')
      shot('7-стикеры')
      await tap('sticker-hello')
      check('стикер дошёл', await h.until(async () => (await feed(chat.id)).length === 4, 20000))
      await back()
      check('«Назад» закрывает стикеры, чат остаётся', (await gone('stickers', 5000)) && (await see('message-input')) !== null)
      // «Удалить…» нажали дважды: второе касание приходится уже на вопрос и ничего удалить не должно
      await hold({ id: 'message-text', text: 'An answer edited' })
      const twice = middle(await need('menu-remove')).join(' ')
      shell(`input tap ${twice} & sleep 0.15; input tap ${twice}; wait`)
      await h.sleep(1500)
      check('«Удалить…» нажали дважды — сообщение цело', (await find('An answer edited')) !== undefined && !screen().some((one) => /^remove-(me|others|all)$/.test(one.id)) && (await see({ id: 'message-text', text: 'An answer edited' }, 3000)) !== null)
      await hold({ id: 'message-text', text: 'An answer edited' })
      await tap('menu-remove')
      check('вопрос называет сообщение, «у себя» стоит первым, «у всех» последним', (await see({ id: 'remove-quote', text: 'An answer edited' }, 5000)) !== null && inOrder(['remove-quote', 'remove-me', 'remove-others', 'remove-all', 'remove-cancel']))
      check('и говорит, у кого не останется', (await see({ exact: 'И у вас, и у собеседника' }, 2000)) !== null)
      shot('7а-удалить')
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
      check('голосовое, файл и картинка видны в ленте', (await reach('message-voice')) !== null && (await reach({ text: 'Отчёт за год.txt' })) !== null && (await reach({ text: 'Вот он какой' })) !== null && (await reach('message-picture')) !== null)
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

    await part(4, 'Картинки, файлы и голосовые', async () => {
      const samples = path.join(root, 'media')
      media('make', samples)
      shell(`rm -rf ${STORE}Pictures/Kot ${STORE}Download/Kot ${STORE}DCIM/Camera ${STORE}Download/*`)
      const pdf = Buffer.alloc(3 * 1024 * 1024, 'кот на даче ')
      put(fromCamera(fs.readFileSync(path.join(samples, 'photo.jpg'))), 'DCIM/Camera/kot-photo.jpg')
      put(pdf, 'Download/Отчёт с телефона.pdf')
      const last = async () => (await feed(chat.id)).at(-1)
      // Самое позднее из одинаковых: оно ниже всех
      const lowest = (id) => screen().filter((one) => one.id === id && visible(one)).sort((a, b) => b.box[1] - a.box[1])[0]
      const tapLowest = async (id) => {
        shell('input tap ' + middle(lowest(id)).join(' '))
        await h.sleep(350)
      }
      const attach = async (kind) => {
        await tap('attach-button')
        await tap('attach-' + kind)
      }

      // Картинка из галереи
      await tap('attach-button')
      check('скрепка предлагает фото, снимок и файл', (await see('attach-gallery')) !== null && (await see('attach-camera')) !== null && (await see('attach-file')) !== null)
      shot('8д-скрепка')
      await tap('attach-gallery')
      await h.sleep(2500)
      shot('8е-галерея')
      await choosePhoto('kot-photo')
      check('выбранное фото стоит над полем ввода, и видно, что уменьшится', (await see({ text: 'Картинка 1536×2048' }, 30000)) !== null && (await see({ text: 'уменьшена' }, 1000)) !== null)
      shot('8ж-фото-выбрано')
      await type('message-input', 'From the gallery')
      await tap('send')
      check('фото с подписью дошло', await h.until(async () => { const one = await last(); return one.image !== null && one.text === 'From the gallery' && one.image.state === 'ready' }, 60000))
      const photo = await last()
      const bytes = Buffer.from((await pc('picture.read', { id: chat.id, pos: photo.pos })).data, 'base64')
      const file = path.join(shots, 'фото.jpg')
      fs.writeFileSync(file, bytes)
      const seen = media('picture', file)
      const near = (color, wanted) => color.every((value, i) => Math.abs(value - wanted[i]) < 24)
      check('снимок повёрнут как надо', seen.width === 1536 && seen.height === 2048 && near(seen.corners[0], [32, 64, 208]) && near(seen.corners[1], [208, 32, 32]), JSON.stringify(seen))
      check('места съёмки и названия камеры в нём больше нет', !bytes.includes('Exif') && !bytes.includes('KotCamera'))

      // GIF уходит как есть и живёт в ленте
      const gif = h.blinkingGif()
      put(gif, 'DCIM/Camera/kot-cat.gif')
      await attach('gallery')
      await choosePhoto('kot-cat')
      await see('attach-thumb', 20000)
      await tap('send')
      check('GIF дошёл таким, какой был', await h.until(async () => { const one = await last(); return one.image !== null && one.image.mime === 'image/gif' && one.image.state === 'ready' }, 60000) && Buffer.from((await pc('picture.read', { id: chat.id, pos: (await last()).pos })).data, 'base64').equals(gif))
      await h.sleep(1500)
      shot('8ж-гифка')
      const spotted = screen().filter((one) => one.id === 'message-picture').sort((a, b) => b.box[1] - a.box[1])[0]
      const colors = new Set()
      for (let i = 0; i < 12 && colors.size < 2; i++) {
        const [red, , blue] = pixel(middle(spotted))
        colors.add(red > blue ? 'красный' : 'синий')
        await h.sleep(170)
      }
      check('и в ленте он шевелится', colors.size === 2, [...colors].join())

      // Видео из галереи уходит файлом
      const video = fs.readFileSync(path.join(samples, 'video.webm'))
      put(video, 'DCIM/Camera/kot-video.webm')
      await attach('gallery')
      await choosePhoto('kot-video')
      check('видео из галереи встаёт к отправке файлом', (await see('attach-draft', 20000)) !== null && (await see({ text: '.webm' }, 10000)) !== null)
      check('и виден его кадр', (await see('attach-thumb', 3000)) !== null)
      shot('8ж-видео')
      await tap('send')
      check('видео дошло', await h.until(async () => { const one = await last(); return one.file !== null && one.file.size === video.length && one.file.state === 'ready' }, 60000), JSON.stringify((await last()).file))

      // Снимок камерой
      const falls = cameraFalls()
      await attach('camera')
      check('первый раз Kot спрашивает о камере', await allow())
      if (await takePhoto(falls)) {
        check('снимок камерой встал над полем ввода', (await see({ text: 'Картинка ' }, 30000)) !== null)
        await tap('attach-remove')
        check('вложение можно убрать', await gone('attach-draft', 5000))
      } else {
        // Вместе с упавшей программой Android 10 закрывает и окно, которое её вызвало
        console.log('       снимок не проверен: программа камеры этого эмулятора падает при запуске')
        await h.sleep(1000)
        if (!topIsKot()) open()
        const where = await either(['attach-button', 'chats'], 30000)
        if (where !== null && where.id === 'chats') await tap({ exact: 'Барсик' })
        check('камера упала — Kot жив, переписка на месте', (await see('attach-button')) !== null && (await see({ text: 'kot-video' })) !== null)
      }

      // Файл
      await attach('file')
      await chooseFile('Отчёт с телефона.pdf')
      check('файл стоит над полем ввода под своим именем', (await see({ id: '', text: 'Отчёт с телефона.pdf' }, 30000)) !== null && (await see('attach-draft')) !== null)
      shot('8з-файл-выбран')
      await tap('send')
      check('файл дошёл', await h.until(async () => { const one = await last(); return one.file !== null && one.file.name === 'Отчёт с телефона.pdf' && one.file.state === 'ready' }, 60000))
      const to = path.join(shots, 'отчёт.pdf')
      await computer.host.call('file.export', { id: chat.id, pos: (await last()).pos, to })
      check('и он такой же, как на телефоне', fs.readFileSync(to).equals(pdf))

      // Присланный файл: сохранить, открыть, поделиться
      const note = Buffer.from('Рыба в холодильнике\n')
      await pc('file.sendBytes', { id: chat.id, data: note.toString('base64'), name: 'Записка.txt', mime: 'text/plain' })
      check('присланный файл скачался сам', (await see({ text: 'Открыть Записка.txt' }, 30000)) !== null)
      await h.sleep(1500)
      shot('8и-файлы')
      await tapLowest('file-save')
      check('сохранён в «Загрузки», в папку Kot', (await h.until(() => files('Download/Kot').length === 1, 10000)) && /^Записка( \(\d+\))?\.txt$/.test(files('Download/Kot')[0]) && take('Download/Kot/' + files('Download/Kot')[0]).equals(note), files('Download/Kot').join())
      await h.sleep(2500)
      await tapLowest('file-share')
      check('«Поделиться» показывает, какой программе отдать', await h.until(() => !topIsKot(), 10000))
      await h.sleep(1500)
      shot('8к-поделиться')
      await toKot()
      await tapLowest('message-file-act')
      check('файл открывается другой программой', await h.until(() => !topIsKot(), 10000))
      await h.sleep(2000)
      shot('8л-открыт')
      await openWithViewer()
      check('и она читает, что в нём', (await see({ text: 'Рыба в холодильнике' }, 20000)) !== null)
      await toKot()
      await pc('file.sendBytes', { id: chat.id, data: note.toString('base64'), name: 'Игра.apk', mime: 'text/plain' })
      await tap({ id: 'message-file-act', text: 'Игра.apk' }, 30000)
      check('программу Kot ставить не предлагает', (await see({ text: 'Kot сам не ставит программы' })) !== null && topIsKot())
      await reach('message-picture')
      await tap('message-picture')
      await need('picture-save')
      shot('8л-картинка')
      await tap('picture-save')
      check('картинка сохраняется в галерею', await h.until(() => files('Pictures/Kot').length === 1, 10000), files('Pictures/Kot').join())
      const kept = files('Pictures/Kot')[0]
      check('и она та же самая', take('Pictures/Kot/' + kept).equals(kept.endsWith('.gif') ? gif : bytes), kept)
      await back()
      if (await see({ text: 'К последним сообщениям' }, 1500)) await tap({ text: 'К последним сообщениям' })

      // Голосовое с телефона. Пока на экране бежит время, uiautomator его не читает: ждёт тишины. Поэтому на ходу —
      // только нажатия по известным местам и снимки, а надписи — когда всё остановилось
      const mic = middle(await need('voice-record'))
      const press = (spot) => shell('input tap ' + spot.join(' '))
      press(mic)
      await allow()
      await h.sleep(3500)
      shot('8м-запись')
      // «Отправить» стоит там же, где был микрофон
      press(mic)
      check('голосовое дошло', await h.until(async () => (await last()).voice !== null && (await last()).voice.state === 'ready', 60000))
      const mine = await last()
      const voice = await pc('voice.read', { id: chat.id, pos: mine.pos })
      const sound = path.join(shots, 'голос.webm')
      fs.writeFileSync(sound, Buffer.from(voice.data, 'base64'))
      const heard = media('voice', sound)
      check('на компьютере оно играет, длина верная, перемотка работает, звук тот, что записывали', mine.voice.duration > 2500 && Math.abs(heard.duration * 1000 - mine.voice.duration) < 120 && Math.abs(heard.shown - heard.duration) < 0.1 && heard.seeked && heard.tones.length >= 2 && heard.tones.every((tone) => Math.abs(tone - 440) < 8), JSON.stringify({ ...heard, told: mine.voice.duration }))
      check('полоска громкости посчитана: звук ровный', mine.voice.wave.length >= 24 && mine.voice.wave.slice(1, -1).every((bar) => bar >= 28), mine.voice.wave.join())
      // Занятый эмулятор второе нажатие задерживает, и случайное становится настоящей записью. А на быстром оно приходит,
      // пока запись только включается, и «Отправить» ещё не нажать: запись идёт дальше. Тогда выбрасываем её (корзина стоит
      // на месте кнопки стикеров) и ждём между нажатиями чуть дольше
      const bin = middle(await need('stickers-button'))
      let before = mine.pos
      let short = false
      for (let i = 0; i < 6 && !short; i++) {
        await need('voice-record')
        before = (await last()).pos
        shell(`input tap ${mic.join(' ')}; sleep ${i * 0.1}; input tap ${mic.join(' ')}`)
        short = (await see({ text: 'Запись слишком короткая' }, 6000)) !== null
        if (!short && (await see('voice-record', 2000)) === null) press(bin)
      }
      check('случайное нажатие не отправляется', short && (await last()).pos === before)
      press(mic)
      await h.sleep(3000)
      key('HOME')
      await h.sleep(3000)
      open()
      check('свернули посреди записи: она остановилась, но цела', (await see({ text: 'Запись остановлена' })) !== null && /^0:0[2-5]$/.test((await need('voice-time')).text))
      await tap('voice-cancel')
      check('запись можно выбросить', (await see('voice-record')) !== null && (await last()).pos === before)

      // Голосовое с компьютера, записанное Chromium
      await pc('voice.send', { id: chat.id, data: fs.readFileSync(path.join(samples, 'voice.webm')).toString('base64'), mime: 'audio/webm', duration: 5940, wave: Array.from({ length: 40 }, (_, i) => (i * 7) % 32) })
      check('присланное голосовое готово слушать', await h.until(async () => { const one = await last(); return one.voice !== null && one.voice.duration === 5940 && screen().filter((node) => node.id === 'message-voice-act').length >= 2 }, 30000))
      await h.sleep(1000)
      const button = () => lowest('message-voice-act')
      // Сколько прослушано, в секундах; null — ничего
      const played = () => { const found = /(\d):(\d\d) \/ 0:0[56]/.exec(screen().map((one) => one.text).join(' ')); return found === null ? null : Number(found[2]) }
      const spot = middle(button())
      press(spot)
      await h.sleep(2500)
      shot('8н-слушаем')
      press(spot)
      await h.until(() => played() !== null, 10000)
      const at = played()
      check('голосовое играет и встаёт на паузу', at >= 1 && at <= 4 && button().desc.startsWith('Слушать'), String(at))
      press(spot)
      await h.sleep(1000)
      check('с паузы доиграло до конца', await h.until(() => button() !== undefined && button().desc.startsWith('Слушать') && played() === null, 20000))
      const wave = lowest('voice-wave')
      press([Math.round(wave.box[0] + (wave.box[2] - wave.box[0]) * 0.7), middle(wave)[1]])
      await h.sleep(500)
      press(spot)
      await h.until(() => played() !== null, 10000)
      const later = played()
      check('нажали на полоску ближе к концу — играет оттуда', later >= 4, String(later))
      await tap('voice-speed')
      check('скорость меняется', (await see({ id: 'voice-speed', text: '1,5×' }, 5000)) !== null)
    })

    // Назад до списка чатов: после части 2 (--only) открыт чат, а то и клавиатура над ним
    const toChats = async () => {
      for (let i = 0; i < 3 && !screen().some((one) => one.id === 'settings-button'); i++) await back()
    }
    // Чат с Барсиком: прежняя часть могла оставить открытым другой, например «Сохранённые»
    const toPeer = async () => {
      await toChats()
      await tap({ exact: 'Барсик' })
      await need('chat')
    }

    await part(5, 'Группа', async () => {
      const group = await pc('groups.create', { title: 'Дачные коты', people: [address] })
      await toChats()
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

    await part(6, 'Управление группой', async () => {
      // Третий человек, Мурка: ещё одно ядро рядом. Чат с ним телефон заводит сам, по адресу
      const murka = fakePhone(h.tmpRoot('android-murka'), { bootstrap, deviceName: 'Мурка' })
      const mk = async (method, params) => ok(await murka.ask('request', method, params))
      try {
        await murka.host.start()
        ok(await murka.ask('setup', 'create'))
        await mk('profile.rename', { name: 'Мурка' })
        const murkaAddress = (await mk('profile')).address
        // Группа по названию — у компьютера или у Мурки
        const groupOf = async (ask, title) => (await ask('chats.list')).find((one) => one.group !== null && one.group.title === title) || null
        const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3]
        // Пояснение под именем участника в сведениях о группе
        const hintOf = (name) => {
          const nodes = screen()
          const row = nodes.find((one) => one.id === 'member' && one.desc === name)
          const hint = row === undefined ? undefined : nodes.find((one) => one.id === 'person-hint' && inside(one.box, row.box))
          return hint === undefined ? null : hint.text
        }
        const members = () => screen().filter((one) => one.id === 'member').length

        for (let i = 0; i < 3 && !screen().some((one) => one.id === 'settings-button'); i++) await back()
        await tap('add-button')
        await tap('new-chat-button')
        await type('new-chat-address', murkaAddress)
        await lower()
        await tap('new-chat-submit')
        const invite = (await need('invite-text', 30000)).text
        await mk('chats.join', { invite })
        await tap('new-chat-open')
        await need('chat', 30000)
        const entered = await h.until(async () => (await mk('chats.list')).some((one) => one.peer === address && one.state === 'ready'), 60000)
        check('чат по адресу: собеседник вошёл по приглашению с экрана', entered && (await gone('invite-notice', 60000)))
        await back()

        // Новая группа
        await tap('add-button')
        await tap('new-group-button')
        await type('new-group-title', 'Dacha')
        await lower()
        check('позвать можно обоих собеседников', await h.until(() => screen().filter((one) => one.id === 'group-candidate').length === 2, 30000))
        await tap({ id: 'group-candidate', text: 'Барсик' })
        await tap({ id: 'group-candidate', text: 'Мурка' })
        shot('6-новая-группа')
        await tap('new-group-submit')
        check('группа создана и открыта', (await see({ id: 'chat-header', text: '' }, 30000)) !== null && (await see({ text: 'Dacha' })) !== null && (await see('message-input')) !== null)
        await tap('chat-header')
        await need('chat-info')
        await scroll()
        check('в сведениях видно, кого позвали', await h.until(() => screen().filter((one) => one.id === 'invited').length === 2, 30000))
        shot('6а-позвали')
        const asked = async (ask) => h.until(async () => { const group = await groupOf(ask, 'Dacha'); return group !== null && group.state === 'invited' }, 60000)
        check('приглашение дошло до обоих', (await asked(pc)) && (await asked(mk)))
        await pc('groups.answer', { id: (await groupOf(pc, 'Dacha')).id, yes: true })
        await mk('groups.answer', { id: (await groupOf(mk, 'Dacha')).id, yes: true })
        await scroll()
        check('оба вступили: три участника', await h.until(() => members() === 3, 60000))

        // Название
        await reveal('group-rename')
        await tap('group-rename-input')
        key('MOVE_END')
        shell("input text '%s2'")
        await h.sleep(300)
        await lower()
        await tap('group-rename-submit')
        check('новое название видно у участников', await h.until(async () => (await groupOf(pc, 'Dacha 2')) !== null, 30000))

        // Помощник
        await member('Барсик')
        shot('6б-участник')
        await tap('person-help')
        check('перед назначением — вопрос', (await see('person-question')) !== null)
        await tap('person-confirm')
        await scroll()
        check('Барсик теперь помощник: у него и на экране', await h.until(async () => (await groupOf(pc, 'Dacha 2')).group.helping && hintOf('Барсик') === 'помощник', 30000))

        // Исключить
        await member('Мурка')
        await tap('person-remove')
        await tap('person-confirm')
        check('Мурку исключили: у неё группа закрылась', await h.until(async () => (await groupOf(mk, 'Dacha 2')).state === 'removed', 60000))
        await scroll()
        check('участников два', await h.until(() => members() === 2, 30000))

        // Позвать снова: отказ, ещё раз, отозвать
        await reveal('group-invite-open')
        check('звать — с предупреждением о прежней переписке', (await see('group-history-warning')) !== null)
        check('позвать можно только Мурку', await h.until(() => screen().filter((one) => one.id === 'group-candidate').length === 1, 30000))
        await tap({ id: 'group-candidate', text: 'Мурка' })
        shot('6в-позвать')
        await tap('group-invite-submit')
        await need('chat-info')
        await scroll()
        check('приглашение в списке, ждём ответа', (await see({ id: 'person-hint', text: 'ждём ответа' }, 30000)) !== null)
        check('Мурку позвали снова', await h.until(async () => (await groupOf(mk, 'Dacha 2')).state === 'invited', 60000))
        await mk('groups.answer', { id: (await groupOf(mk, 'Dacha 2')).id, yes: false })
        check('отказ виден', (await see({ id: 'person-hint', text: 'приглашение отклонено' }, 60000)) !== null)
        await reveal('invited')
        await tap('invited-again')
        check('«Позвать снова» — опять ждём ответа', (await see({ id: 'person-hint', text: 'ждём ответа' }, 30000)) !== null)
        await reveal('invited')
        await tap('invited-cancel')
        check('приглашение отозвано', await gone('invited', 30000))

        // Передать группу
        await member('Барсик')
        await tap('person-hand')
        await tap('person-confirm')
        check('группу ведёт Барсик', await h.until(async () => (await groupOf(pc, 'Dacha 2')).group.leading, 60000))
        await scroll()
        const handed = await h.until(() => hintOf('Барсик') === 'ведёт группу' && !screen().some((one) => one.id === 'group-invite-open'), 30000)
        await scroll(true)
        check('у телефона управления больше нет', handed && (await see('chat-info')) !== null && !screen().some((one) => one.id === 'group-rename'))
        shot('6г-передали')

        // Выйти из меню чата в списке, удалить из самого чата
        await back()
        await back()
        await hold({ text: 'Dacha 2' })
        await tap('chat-menu-leave')
        check('вопрос о выходе — в той же панели', (await see('group-leave-question')) !== null)
        shot('6д-выйти')
        await tap('group-leave-confirm')
        check('телефон вышел из группы', await h.until(async () => !(await groupOf(pc, 'Dacha 2')).group.people.some((one) => one.address === address && one.member), 60000))
        await tap({ text: 'Dacha 2' })
        await tap('left-erase', 30000)
        check('вопрос об удалении', (await see('group-erase-question')) !== null)
        await tap('group-erase-confirm')
        check('группа удалена, снова список', (await see('settings-button', 30000)) !== null && (await gone({ text: 'Dacha 2' }, 30000)))
        check('у Барсика группа осталась', (await groupOf(pc, 'Dacha 2')) !== null)

        // Помощник ведёт группу, если ведущего долго нет. Ждать месяц проверке незачем: ведущего ждут 30 секунд
        const restart = async (more) => {
          configure({ bootstrap, tone: 440, ...more })
          shell('am force-stop ' + APP)
          open()
          await need('chats', 60000)
        }
        await restart({ leadAfter: 30000 })
        const { id: murkaGroup } = await mk('groups.create', { title: 'Murka', people: [address] })
        await tap({ text: 'Murka' }, 60000)
        await tap('group-invite-yes', 30000)
        await need('message-input', 60000)
        check('Мурка назначила телефон помощником', await h.until(async () => (await murka.ask('request', 'groups.help', { id: murkaGroup, address, on: true })).ok, 60000))
        await tap('chat-header')
        await need('chat-info')
        await scroll()
        check('помощник зовёт людей, а исключить ведущего не может', await h.until(() => hintOf('Вы') === 'помощник' && screen().some((one) => one.id === 'group-invite-open'), 30000))
        await member('Мурка')
        await need('person-address')
        check('у ведущего в панели только адрес', screen().every((one) => !['person-remove', 'person-help', 'person-hand'].includes(one.id)))
        await back()
        await scroll(true)
        await murka.host.close()
        check('ведущего давно нет: телефону предлагают вести группу', (await see('group-vacant', 180000)) !== null)
        shot('6е-ведущего-нет')
        await tap('group-takeover')
        await tap('group-takeover-confirm')
        await h.sleep(1000)
        await scroll()
        check('группу ведёт телефон', await h.until(() => hintOf('Вы') === 'ведёт группу' && hintOf('Мурка') === 'помощник', 60000))

        // Выйти, когда передать группу некому: выход ждёт, и передумать можно из того же меню чата
        for (let i = 0; i < 3 && !screen().some((one) => one.id === 'settings-button'); i++) await back()
        const menuLeave = async () => {
          await hold({ text: 'Murka' })
          await tap('chat-menu-leave')
        }
        await menuLeave()
        const words = (await need('group-leave-question')).text
        check('передать некому: группу примет тот, кто появится первым', words.includes('появится первым'), words)
        await tap('group-leave-confirm')
        await gone('chat-menu')
        await menuLeave()
        check('выход ждёт', (await see('group-leaving', 15000)) !== null)
        shot('6ж-выход-ждёт')
        await tap('group-stay')
        check('передумали: выход отменён', (await see('group-leave-question', 15000)) !== null)
        await back()
        await restart({})
        check('Kot запустился снова, группа на месте', (await see({ text: 'Murka' }, 30000)) !== null)
      } finally {
        await murka.host.close().catch(() => {})
      }
    })

    await part(7, 'Поиск и настройки', async () => {
      // Найденное лежит далеко: между ним и концом ленты сообщения самой разной высоты
      for (let i = 0; i < 24; i++) await pc('msg.send', { id: chat.id, text: i % 3 === 0 ? LONG : 'Мяу ' + i })
      for (let i = 0; i < 3 && (await either(['search-button', 'chat'], 10000)).id === 'chat'; i++) await back()
      await h.sleep(3000)
      const strip = await see('online-notice', 5000)
      await tap('search-button')
      check('над чатами полоса с просьбой, а при поиске её нет, и чаты на месте', strip !== null && (await gone('online-notice', 5000)) && (await see('chat-item', 5000)) !== null && !screen().some((one) => one.id === 'tab'))
      await type('search', 'hello')
      check('поиск нашёл сообщение', (await see('found-message', 20000)) !== null)
      check('сказано, что это сообщения, а в строке — кто написал', (await need('found-title')).text === 'Сообщения' && (await see({ id: 'found-text', text: 'Вы: ' }, 3000)) !== null, JSON.stringify(screen().filter((one) => one.id.startsWith('found')).map((one) => one.text)))
      shot('11а-поиск')
      await tap('found-message')
      const there = await see({ id: 'message-text', text: 'Hello from the phone' })
      shot('11а-найденное')
      check('найденное открывается в переписке', there !== null)
      await back()
      check('«Назад» вернуло к найденному', (await see('found-message')) !== null)
      await lower()
      await back()
      check('ещё «Назад» закрывает поиск, а не Kot', (await see('settings-button', 5000)) !== null)
      await tap('me-button')
      check('свой кружок открывает профиль', (await see('profile-name', 8000)) !== null)
      await back()
      await tap('settings-button')
      await pick('open-profile')
      await type('profile-name', 'Pushok')
      key('BACK')
      await pick('profile-save')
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
      await turn(1)
      check('телефон повернули — набранное на месте', (await see({ id: 'message-input', text: 'alf a word' })) !== null) // первую букву клавиатура то поднимает, то нет
      shot('11д-набок')
      await turn(0)
      await tap('send')
      await back()
    })

    await part(8, 'Работа в фоне', async () => {
      check('служба «Kot на связи» работает', service())
      check('и не даёт процессору заснуть', awake() === 'on', awake())
      // Android отключит Kot от сети, пока телефон лежит: об этом говорит полоса над чатами
      for (let i = 0; i < 3 && (await see('chats', 2000)) === null; i++) await back()
      check('над чатами сказано, что сообщение можно пропустить', (await see('online-notice')) !== null)
      shot('12-разрешение')
      await tap('online-allow')
      check('кнопка открывает вопрос системы', await h.until(() => /RequestIgnoreBatteryOptimizations/.test(shell('dumpsys activity activities')), 10000))
      shot('12-вопрос')
      shell('dumpsys deviceidle whitelist +' + APP)
      key('BACK')
      check('разрешили — полосы нет', await gone('online-notice', 10000))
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
      check('сети нет — процессор спит', await h.until(() => awake() === 'off', 15000), awake())
      const old = pid()
      kill(old)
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
      check('глубокий сон Android просьбу не спать не отменил', awake() === 'on', awake())
      check('телефон лежит без дела: с разрешением сообщение приходит', await h.until(() => notices().some((one) => one.text === 'Ночью'), 60000), JSON.stringify(notices()))
      shell('dumpsys deviceidle unforce')
      shell('dumpsys battery reset')
      shell('input keyevent KEYCODE_WAKEUP')
      shell('wm dismiss-keyguard')
      await h.sleep(1000)
      open()
      check('окно открылось снова, переписка на месте', (await see({ text: 'Ночью' }, 30000)) !== null)
    })

    await part(9, 'Телефон перезагрузили', async () => {
      adb(['reboot'])
      await h.sleep(5000)
      adb(['wait-for-device'])
      await h.until(() => shell('getprop sys.boot_completed', { quiet: true }).trim() === '1', 180000)
      // О конце загрузки Android говорит программам по очереди, а на медленном эмуляторе кто-то перед Kot может думать
      // и две минуты: сам Kot после этого запускается сразу
      check('Kot запустился сам', await h.until(service, 300000))
      await pc('msg.send', { id: chat.id, text: 'С добрым утром' })
      check('сообщение пришло, окно не открывали', await h.until(() => notices().some((one) => one.text === 'С добрым утром'), 90000), JSON.stringify(notices()))
      shell('input keyevent KEYCODE_WAKEUP')
      shell('wm dismiss-keyguard')
      await h.sleep(3000)
      open()
      check('переписка открывается', (await see({ text: 'С добрым утром' }, 60000)) !== null)
    })

    await part(10, 'Код-пароль', async () => {
      await toChats()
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
      // О новом говорит уведомление без слов: и когда Kot свёрнут, и когда на экране его замок. Своё у Kot ещё одно, «Kot на связи»
      const told = () => notices().filter((one) => one.title === 'Kot')
      const wordless = () => notices().every((one) => !/Тайна|замка/.test(one.text) && one.title !== 'Барсик')
      await pc('msg.send', { id: chat.id, text: 'У замка' })
      check('Kot заперт, но на экране: о сообщении сказано и тут, без слов', (await h.until(() => told().length === 1, 30000)) && wordless(), JSON.stringify(notices()))
      key('HOME')
      await h.sleep(1500)
      open()
      check('свернули и открыли — уведомление ушло', await h.until(() => told().length === 0, 10000), JSON.stringify(notices()))
      key('HOME')
      await h.sleep(2000)
      await pc('msg.send', { id: chat.id, text: 'Тайна' })
      check('уведомление запертого Kot не говорит, кто и что', (await h.until(() => told().length === 1, 30000)) && wordless(), JSON.stringify(notices()))
      open()
      await h.until(() => told().length === 0, 10000)
      await pc('msg.send', { id: chat.id, text: 'Снова у замка' })
      const again = await h.until(() => told().length === 1, 30000)
      await type('unlock-input', '2580')
      check('набрали код — уведомление ушло вместе с замком', again && (await see('chat-item', 60000)) !== null && (await h.until(() => told().length === 0, 10000)), JSON.stringify(notices()))
      key('HOME')
      await h.sleep(1000)
      shell('am force-stop ' + APP)
      open()
      check('после перезапуска нужен код', (await see('unlock-input', 60000)) !== null)
      // Двойное касание «Стереть данные» только задаёт последний вопрос: до 0.30.0 второе касание само на него отвечало.
      // Быстрая команда касания есть с Android 12; прежняя запускается дольше, чем длится двойное касание
      if (Number(android) >= 12) {
        await tap('forgot')
        const at = middle(await need('erase')).join(' ')
        shell(`cmd input tap ${at}; cmd input tap ${at}`)
        await h.sleep(4000)
        check('двойное касание «Стереть данные» ничего не стёрло', screen().some((one) => one.id === 'erase-confirm') && screen().some((one) => one.id === 'unlock-input'))
        await tap({ exact: 'Отмена' })
      }
      // Кнопку не нажимаем: код набран целиком — Kot проверяет его сам
      await type('unlock-input', '1111')
      check('неверный код не подходит', (await see('unlock-error', 30000)) !== null)
      await type('unlock-input', '2580')
      check('верный открывает без кнопки, чаты на месте', (await see('chat-item', 60000)) !== null)
    })

    // Телефон входит под личностью компьютера: чаты и «Сохранённые» у них теперь общие
    let paired = false
    const pair = async () => {
      paired = true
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
    }

    await part(11, 'Телефон — второе устройство', async () => {
      await pair()
      const count = (await pc('chats.list')).length
      check('чаты компьютера пришли', await h.until(() => screen().filter((one) => one.id === 'chat-item').length === count, 120000))
      await tap({ id: 'chat-item', text: '' })
      check('у компьютера в списке два устройства', await h.until(async () => (await pc('devices.list')).devices.length === 2, 30000))
      shot('16-второе')
    })

    // «Сохранённые» на телефоне — те же, что на компьютере: для частей 12 и 31
    const notes = async () => {
      const { id: saved } = await pc('saved.open')
      if (!paired) await pair()
      const card = async (words) => (await feed(saved)).find((one) => one.card !== null && one.text.includes(words))
      const state = async (words, test, ms = 40000) => h.until(async () => { const one = await card(words); return one !== undefined && test(one.card) }, ms)
      // Срабатывает напоминание по часам телефона, а эмулятор отстаёт от компьютера и на минуту. Прошедшего времени
      // не примет ни тот, ни другой, поэтому считаем от тех часов, что впереди, и ждём с запасом
      const lag = Number(shell('date +%s%3N')) - Date.now()
      const now = () => Date.now() + lag
      const add = (text, seconds, repeat = 'none') => pc('saved.add', { card: { kind: 'remind', text, at: Math.max(now(), Date.now()) + seconds * 1000, repeat } })
      const ring = (text) => h.until(() => notices().some((one) => one.text === text), 150000)
      const toSaved = async () => {
        open()
        // Сюда приходят и сразу после того, как Kot закрыла система: на занятом компьютере он поднимается полминуты
        for (let i = 0; i < 4 && (await either(['chats', 'chat'], 60000))?.id === 'chat'; i++) {
          if (screen().some((one) => one.text === 'Сохранённые')) return
          await back()
        }
        await tap({ exact: 'Сохранённые' }, 60000)
        await need('message-input')
      }
      return { saved, card, state, now, add, ring, toSaved }
    }

    await part(12, '«Сохранённые»', async () => {
      const { saved, card, state, now, add, ring, toSaved } = await notes()
      // «Завтра в 9:00» — по часам телефона, а у эмулятора они могут стоять по другому поясу, чем у компьютера
      const zone = /([+-])(\d\d)(\d\d)/.exec(shell('date +%z'))
      const shift = (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3])) * 60000
      const nine = (ms) => { const there = new Date(ms + shift); return there.getUTCHours() === 9 && there.getUTCMinutes() === 0 }

      // Своя вкладка, которую на компьютере создали пустой: на телефоне она тоже пустая (до 0.25.0 в ней были бы все чаты)
      open()
      if ((await either(['chats', 'chat'], 60000)).id === 'chat') await back()
      const home = await pc('tabs.save', { tab: { id: null, name: 'Дом', chats: [], personal: false, groups: false, unread: false } })
      await tap({ exact: 'Дом' }, 60000)
      check('вкладка, созданная пустой, пустая и на телефоне', (await see({ text: 'Во вкладке пока нет чатов. Добавить:' })) !== null && screen().every((one) => one.id !== 'chat-item'))
      await pc('tabs.remove', { id: home })
      check('на компьютере её удалили — на телефоне снова все чаты', (await see('chat-item', 60000)) !== null && !screen().some((one) => one.text === 'Дом'))

      // Список дел
      await pc('saved.add', { card: { kind: 'todo', title: 'Купить', items: [{ text: 'Молоко' }, { text: 'Хлеб' }], seen: [] } })
      await toSaved()
      check('список дел с компьютера виден карточкой', (await see({ id: 'card-title', exact: 'Купить' }, 60000)) !== null && (await see({ id: 'todo-count', exact: 'Сделано 0 из 2' })) !== null)
      await tap({ id: 'todo-item', text: 'Молоко' })
      check('отметка с телефона дошла до компьютера', await state('Купить', ({ items }) => items[0].done && !items[1].done))
      const list = await card('Купить')
      await pc('saved.tick', { id: saved, pos: list.pos, item: list.card.items[1].id, on: true })
      check('отметка с компьютера видна на телефоне', (await see({ id: 'todo-count', exact: 'Всё сделано' }, 40000)) !== null)
      shot('17-список-дел')

      await tap('attach-button')
      await need('card-new-todo')
      shot('18-плюс')
      await tap('card-new-todo')
      await need('card-form')
      await type('todo-title', 'trip')
      await type('todo-line', 'tent')
      key('ENTER')
      await h.sleep(500)
      shell("input text 'rope'")
      await h.sleep(500)
      shot('19-новый-список')
      // Android 10 рисовал часть формы под чатом, который она закрывает: в ней не было ни шапки, ни первой надписи
      const lost = unpainted()
      check('в форме нарисовано всё, что в ней есть', lost.length === 0, 'не видно: ' + lost.join(', '))
      check('ввод переходит к следующему делу', screen().filter((one) => one.id === 'todo-line').map((one) => one.text.toLowerCase()).slice(0, 2).join() === 'tent,rope')
      key('BACK')
      await pick('card-save')
      check('список с телефона дошёл до компьютера', await state('rip', ({ title, items }) => title.toLowerCase() === 'trip' && items.map((one) => one.text.toLowerCase()).join() === 'tent,rope'))

      // Готовый список вставляют одним куском
      await pc('msg.send', { id: saved, text: 'Раз\nДва\nТри' })
      await hold({ id: 'message-text', text: 'Раз' })
      await tap('menu-copy')
      await tap('attach-button')
      await tap('card-new-todo')
      await tap('todo-line')
      key('PASTE')
      await h.sleep(800)
      check('вставленный список разложился по делам', screen().filter((one) => one.id === 'todo-line').map((one) => one.text).slice(0, 3).join() === 'Раз,Два,Три', JSON.stringify(screen().filter((one) => one.id === 'todo-line').map((one) => one.text)))
      key('BACK')
      await h.sleep(400)
      await tap('todo-remove')
      await pick('card-save')
      check('лишнее дело убрали, остальные записались', await state('Два', ({ title, items }) => title === '' && items.map((one) => one.text).join() === 'Два,Три'))

      // Напоминание
      await tap('attach-button')
      await tap('card-new-remind')
      await type('remind-text', 'call home')
      key('BACK')
      await pick('remind-quick-morning')
      shot('20-напоминание')
      const before = (await need('remind-at')).text
      check('готовый вариант встал', before === 'завтра, 09:00', before)
      await pick('remind-date')
      await need('android:id/button1')
      shot('21-день')
      await tap('android:id/button1')
      await pick('remind-time')
      await need('android:id/button1')
      shot('22-час')
      await tap('android:id/button1')
      check('окошки дня и часа ничего не испортили', (await need('remind-at')).text === before, (await need('remind-at')).text)
      await pick('remind-repeat-day')
      await pick('card-save')
      check('напоминание с телефона у компьютера: время и повтор те же', await state('all home', ({ at, repeat }) => nine(at) && at > now() && repeat === 'day'), JSON.stringify((await card('all home'))?.card))
      const alarms = () => shell('dumpsys alarm').split('\n').filter((line) => line.includes('kot.ALARM'))
      check('система знает, когда будить Kot', await h.until(() => alarms().length > 0, 10000))

      // Сработало, пока Kot открыт
      await add('Полить цветы', 12)
      await h.sleep(2000)
      check('сработало при открытом Kot: полоса вверху', (await see({ id: 'reminder-text', text: 'Полить цветы' }, 120000)) !== null)
      // Поверх полосы несколько секунд стоит само уведомление
      await h.sleep(9000)
      shot('23-полоса')
      await back()
      check('и над списком чатов тоже', (await see('chats')) !== null && (await see('reminder-text', 5000)) !== null)
      shot('24-полоса-над-списком')
      // Полоса стоит на месте и не листается: при крупном шрифте и на боку она не должна вытеснить чаты
      try {
        for (const [scale, side, name] of [['1.3', 0, 'крупнее'], ['2.0', 0, 'крупно'], ['1.0', 1, 'на-боку']]) {
          const title = side === 1 ? 'телефон на боку' : 'шрифт ×' + scale
          shell('settings put system font_scale ' + scale)
          await h.sleep(3500)
          await turn(side)
          await need('reminder-text', 15000)
          const [, high] = shown()
          const { box } = await need('chats', 15000)
          const bad = squeezed()
          check(title + ': напоминание не вытесняет чаты, кнопки видны', box[1] < high * 0.62 && covered(['reminder-text', 'reminder-done', 'reminder-snooze']).length === 0 && bad.length === 0, JSON.stringify({ box, high, bad }))
          shot('24-полоса-' + name)
          // Обе кнопки либо рядом с напоминанием, и места ему хватает, либо под ним, и ширина вся его
          const [strip, text, done, snooze] = [(await need('reminders')).box, (await need('reminder-open')).box, (await need('reminder-done')).box, (await need('reminder-snooze')).box]
          const under = done[1] >= text[3] - 2
          const least = under ? (strip[2] - strip[0]) * 0.85 : 130 * Number(scale) * density() - 2
          const right = scale === '2.0' ? under : side === 1 ? !under : true
          check('и оно читается: кнопки ' + (under ? 'вместе ушли под него' : 'вместе стоят рядом'), right && Math.abs(done[1] - snooze[1]) <= 2 && (under || done[0] >= text[2]) && text[2] - text[0] >= least, JSON.stringify({ strip, text, done, snooze }))
        }
      } finally {
        shell('settings put system font_scale 1.0')
        await turn(0)
      }
      await tap('reminder-open')
      check('нажатие ведёт к карточке', (await see({ id: 'card-text', text: 'Полить цветы' })) !== null)
      await tap('reminder-snooze')
      shot('25-отложить')
      await tap('snooze-tomorrow')
      check('отложили до утра — полоса ушла', await gone('reminders', 10000))
      check('и компьютер это знает', await state('Полить цветы', ({ at, plan }) => at !== plan && nine(at)))

      // Сработало, пока Kot свёрнут: кнопки уведомления
      key('HOME')
      await add('Позвонить маме', 15)
      check('уведомление о напоминании с текстом', await ring('Позвонить маме'), JSON.stringify(notices()))
      const note = notices().find((one) => one.text === 'Позвонить маме')
      check('кнопок в нём три', note !== undefined && note.buttons.join() === 'Готово,Через 10 минут,Через час', JSON.stringify(note))
      shell('cmd statusbar expand-notifications')
      await h.sleep(3000)
      shot('26-уведомление')
      await tap({ text: 'Через 10 минут' })
      const snoozed = now()
      check('«Через 10 минут» отложило на 10 минут', await state('Позвонить маме', ({ at }) => Math.abs(at - snoozed - 600000) < 20000))
      check('и уведомление ушло', await h.until(() => !notices().some((one) => one.text === 'Позвонить маме'), 10000))
      shell('cmd statusbar collapse')
      await add('Вынести мусор', 15)
      await ring('Вынести мусор')
      shell('cmd statusbar expand-notifications')
      await h.sleep(3000)
      await tap({ text: 'Вынести мусор' })
      check('нажатие на уведомление открывает само напоминание', (await see({ id: 'card-text', text: 'Вынести мусор' }, 20000)) !== null)
      await tap({ id: 'remind-done', text: '' })
      check('«Готово» на карточке убирает полосу и уведомление', (await gone('reminders', 10000)) && !notices().some((one) => one.text === 'Вынести мусор'))

      // Смахнули уведомление, а потом система перезапустила Kot: второй раз оно не появляется
      await add('Проветрить', 5)
      await ring('Проветрить')
      key('HOME')
      shell('cmd statusbar expand-notifications')
      await h.sleep(3000)
      // Занятый эмулятор движение пальца может и не заметить: тогда смахиваем ещё раз
      let swiped = false
      for (let i = 0; i < 4 && !swiped; i++) {
        const [x, y] = middle(await need({ text: 'Проветрить' }))
        shell(`input swipe ${x} ${y} ${x * 2 + 400} ${y} 200`)
        swiped = await h.until(() => !notices().some((one) => one.text === 'Проветрить'), 5000)
      }
      check('уведомление смахивается', swiped)
      shell('cmd statusbar collapse')
      const old = pid()
      kill(old)
      await h.until(() => pid() !== '' && pid() !== old && service(), 60000)
      await toSaved()
      check('Kot перезапустился — оно осталось только в полосе', (await see({ id: 'reminder-text', text: 'Проветрить' }, 30000)) !== null && !notices().some((one) => one.text === 'Проветрить'), JSON.stringify(notices()))
      await tap('reminder-done')
      await gone('reminders', 10000)

      // Связь в фоне выключена, процесса нет, телефон спит: будит только система
      await back()
      await tap('settings-button')
      await pick('open-background')
      await tap('online-switch')
      await h.until(() => !service(), 10000)
      await back()
      await back()
      const dead = async () => {
        key('HOME')
        await h.sleep(1500)
        return h.until(() => {
          shell('am kill ' + APP)
          return pid() === ''
        }, 20000)
      }
      await add('Выключить суп', 45)
      await h.until(() => alarms().length > 0 && Boolean(screen().length), 5000)
      await h.sleep(6000)
      check('Kot в памяти нет', await dead())
      shell('dumpsys battery unplug')
      shell('input keyevent KEYCODE_SLEEP')
      shell('dumpsys deviceidle force-idle')
      check('телефон спит, Kot закрыт — напоминание сработало', await ring('Выключить суп'), JSON.stringify(notices()))
      shell('dumpsys deviceidle unforce')
      shell('dumpsys battery reset')
      shell('input keyevent KEYCODE_WAKEUP')
      shell('wm dismiss-keyguard')
      await dead()
      shell('cmd statusbar expand-notifications')
      await h.sleep(3000)
      shot('27-без-процесса')
      // Android 10 пишет кнопки заглавными, а как они названы на самом деле, говорит их описание
      await tap({ id: 'android:id/action0', text: 'Готово' })
      check('«Готово» без запущенного Kot тоже действует', await state('Выключить суп', ({ done }) => done !== null, 60000))
      check('и уведомление ушло', await h.until(() => !notices().some((one) => one.text === 'Выключить суп'), 10000))
      shell('cmd statusbar collapse')

      // Перезагрузка стирает будильники системы
      await add('После перезагрузки', 150)
      await h.sleep(8000)
      adb(['reboot'])
      await h.sleep(5000)
      adb(['wait-for-device'])
      await h.until(() => shell('getprop sys.boot_completed', { quiet: true }).trim() === '1', 180000)
      check('телефон перезагрузили, Kot не открывали — напоминание сработало', await h.until(() => notices().some((one) => one.text === 'После перезагрузки'), 240000), JSON.stringify(notices()))
      shell('input keyevent KEYCODE_WAKEUP')
      shell('wm dismiss-keyguard')
      await h.sleep(3000)
    })

    await part(31, 'Пароли в «Сохранённых» и замок', async () => {
      const { saved, card, state, add, toSaved } = await notes()
      await toSaved()
      await tap('attach-button')
      await tap('card-new-secret')
      check('кода ещё нет: сначала просят его придумать', (await see('secret-no-passcode')) !== null)
      shot('28-сначала-код')
      await type('passcode-new', '2580')
      await type('passcode-repeat', '2580')
      key('BACK')
      await pick('passcode-submit')
      await need('card-form', 30000)
      await type('secret-title', 'router')
      await type('secret-user', 'admin')
      await type('secret-word', 'qwe-777')
      key('BACK')
      await h.sleep(500)
      const banned = (windows) => windows.split(/Window #\d+/).some((one) => one.includes(APP + '/') && /\bSECURE\b/.test(one))
      const secure = () => banned(shell('dumpsys window windows'))
      check('набирают пароль — снимок экрана запрещён', secure())
      await pick('card-save')
      check('пароль с телефона у компьютера', await state('outer', ({ kind, login }) => kind === 'secret' && login === 'admin'))
      const { pos } = await card('outer')
      check('и он тот самый', ok(await computer.host.call('saved.reveal', { id: saved, pos }).then((result) => ({ ok: true, result }))).password === 'qwe-777')
      check('форма закрыта — снимать экран можно', await h.until(() => !secure(), 5000))
      shot('29-пароль')
      await tap('secret-show')
      check('код только что вводили: пароль показан сразу', (await see({ id: 'secret-password', text: 'qwe-777' })) !== null)
      check('пароль на экране — снимок запрещён', secure())
      shot('30-пароль-показан')
      // Пароль спрятали, а кадр с ним Android держит на экране ещё мгновение: запрет должен пережить и его
      const [x, y] = middle(await need('secret-show'))
      check('пароль прячут — снимок запрещён ещё секунду', banned(shell(`input tap ${x} ${y}; sleep 0.4; dumpsys window windows`)))
      check('спрятали', await gone('secret-password', 5000))
      check('и снимать экран снова можно', await h.until(() => !secure(), 5000))
      await tap('secret-copy')
      check('сказано, что пароль скопирован и сотрётся', (await see({ id: 'secret-copied', text: '30 секунд' })) !== null)
      // Android ненадолго показывает поверх строки ввода свою плашку «Скопировано»
      await h.sleep(9000)
      await tap('message-input')
      key('PASTE')
      await h.sleep(500)
      check('скопированный пароль вставляется', (await need('message-input')).text === 'qwe-777', (await need('message-input')).text)
      for (let i = 0; i < 7; i++) key('DEL')
      await tap('secret-copy')
      key('HOME')
      await h.sleep(36000)
      open()
      await tap('message-input')
      key('PASTE')
      await h.sleep(500)
      const left = (await need('message-input')).text
      check('Kot свернули, прошло 30 секунд — пароля в буфере нет', !left.includes('qwe'), left)
      key('BACK')

      // Под замком
      await back()
      await back()
      await add('Тайное дело', 25)
      await h.sleep(4000)
      open()
      await tap('lock-button')
      await need('unlock-input')
      key('HOME')
      check('Kot заперт: уведомление просит его открыть и не говорит о чём', await h.until(() => notices().some((one) => /^Откройте Kot/.test(one.text)), 120000), JSON.stringify(notices()))
      check('текста и кнопок в нём нет', notices().every((one) => !one.text.includes('Тайное') && one.buttons.length === 0), JSON.stringify(notices()))
      shot('31-под-замком')
      open()
      await type('unlock-input', '2580')
      check('открыли — напоминания на месте', (await see({ id: 'reminder-text', text: 'Тайное дело' }, 30000)) !== null)
      shot('32-открыли')
      await tap({ exact: 'Сохранённые' })
      await tap('secret-show')
      check('после замка пароль снова просит код', (await see('secret-gate')) !== null)
      shot('33-код-для-пароля')
      await type('passcode-current', '1111')
      check('неверный код не подходит', (await see('dialog-error', 30000)) !== null)
      // Первое «Назад» убирает клавиатуру, если она ещё на экране
      await lower()
      check('вопрос о коде ещё на экране', (await see('secret-gate')) !== null)
      await back()
      check('«Назад» закрывает вопрос, а не чат', (await gone('secret-gate', 5000)) && (await see('chat')) !== null)
    })

    await part(13, 'QR-код и «Пригласить в Kot»', async () => {
      const toList = async () => {
        open()
        for (let i = 0; i < 6 && (await see('chats', 2500)) === null; i++) await back()
        await need('chats')
      }
      const person = async (name) => {
        const one = fakePhone(h.tmpRoot('android-' + name), { bootstrap, deviceName: name })
        await one.host.start()
        ok(await one.ask('setup', 'create'))
        const call = async (method, params) => ok(await one.ask('request', method, params))
        await call('profile.rename', { name })
        return { call, close: () => one.host.close(), chat: async () => (await call('chats.list')).find((chat) => chat.group === null && chat.state === 'ready') }
      }
      const chooser = () => h.until(() => /mCurrentFocus=.*(Chooser|Resolver|intentresolver)/i.test(shell('dumpsys window | grep mCurrentFocus')), 15000)
      const vera = await person('Вера')
      const mark = await person('Марк')
      try {
        // Показать свой адрес кодом
        await toList()
        await tap('settings-button')
        const own = (await need('my-address')).text
        await reveal('my-address-qr')
        await need('qr-code')
        await h.sleep(1200)
        shot('35-мой-адрес-кодом')
        const shown = readQr(points())
        check('код на экране читается, и в нём свой адрес', shown === own, shown)
        await back()
        check('«Назад» закрывает код', await gone('qr-code', 5000))

        // Создать приглашение и отправить
        await toList()
        await tap('add-button')
        shot('36-плюс')
        await tap('invite-button')
        check('приглашения ещё нет: предложено создать', (await see('kot-invite-make')) !== null)
        shot('37-приглашения-нет')
        await tap('kot-invite-make')
        const invite = (await need('kot-invite', 20000)).text
        check('приглашение создано', /^[a-z0-9]{104}$/.test(invite), invite)
        await h.sleep(500)
        shot('38-приглашение')
        await reveal('kot-invite-share')
        check('«Отправить» открывает выбор программы', await chooser())
        await h.sleep(1500)
        shot('39-отправить')
        await back()
        await need('kot-invite')
        await reveal('kot-invite-share-qr')
        check('«Отправить картинкой» — тоже', await chooser())
        await h.sleep(1500)
        shot('40-отправить-картинкой')
        const sent = path.join(shots, 'приглашение.png')
        fs.writeFileSync(sent, adb(['exec-out', `run-as ${APP} sh -c 'cat cache/sent/*.png'`], { binary: true }))
        const gray = media('gray', sent)
        const inside = readQr({ ...gray, data: Buffer.from(gray.data, 'base64').reduce((out, value, i) => out.fill(value, i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4), Buffer.alloc(gray.width * gray.height * 4)) })
        check('на картинке то же приглашение', inside === invite, inside)
        await back()
        await need('kot-invite')

        // Гость просится, пока Kot свёрнут
        key('HOME')
        await h.sleep(1500)
        await vera.call('chats.join', { invite: 'Пиши мне в Kot:\n' + invite })
        check('о просьбе сказало уведомление', await h.until(() => notices().some((one) => one.title === 'Вера' && one.text === 'Хочет написать вам'), 60000), JSON.stringify(notices()))
        shell('cmd statusbar expand-notifications')
        await h.sleep(3000)
        shot('41-просьба-уведомлением')
        await tap({ text: 'Хочет написать вам' })
        check('нажатие открыло список, просьба над ним', (await see({ id: 'guest-name', text: 'Вера' }, 20000)) !== null && (await see('chats', 1000)) !== null)
        shot('42-просьба')
        await tap('guest-accept')
        check('приняли — чат появился у обоих', (await h.until(async () => (await vera.chat()) !== undefined, 60000)) && (await gone('guest')) && (await see({ exact: 'Вера' }, 20000)) !== null)
        await vera.call('msg.send', { id: (await vera.chat()).id, text: 'Спасибо, что приняли' })
        check('и в нём можно писать', (await see({ text: 'Спасибо, что приняли' }, 40000)) !== null)
        await mark.call('chats.join', { invite })
        await need({ id: 'guest-name', text: 'Марк' }, 60000)
        await tap('guest-decline')
        check('отклонили — просьбы нет, и чата нет', (await gone('guest')) && (await mark.chat()) === undefined)

        // Самому войти по приглашению: код с картинки, камеру не разрешили
        const back2 = await mark.call('guests.invite')
        shell(`pm revoke ${APP} android.permission.CAMERA`, { quiet: true })
        await h.sleep(1500)
        await toList()
        shell(`rm -rf ${STORE}DCIM/Camera`)
        put(fs.readFileSync(path.join(ROOT, 'mobile', 'assets', 'icon.png')), 'DCIM/Camera/kot-icon.png')
        await tap('add-button')
        await tap('join-button')
        await tap('join-scan')
        await refuse()
        check('камеру не разрешили: сказано, где разрешить', (await see('qr-camera-error')) !== null)
        await tap('qr-picture')
        await h.sleep(2500)
        await choosePhoto('kot-icon')
        check('на картинке без кода так и сказано', (await see('qr-error', 20000)) !== null)
        shot('43-кода-нет')
        put(qrPng(back2), 'DCIM/Camera/kot-qr.png')
        await h.sleep(1500)
        await tap('qr-picture')
        await h.sleep(2500)
        await choosePhoto('kot-qr')
        check('приглашение с картинки встало в поле', (await gone('qr-scan', 20000)) && (await need('join-invite')).text === back2, (await need('join-invite')).text)
        await reveal('join-submit')
        check('сказано, что просьба отправлена', (await see('join-asked', 20000)) !== null)
        shot('44-просьба-отправлена')
        await tap('join-asked-done')
        check('над списком видно, чьего ответа ждём', (await see('ask', 10000)) !== null)
        shot('45-ждём-ответа')
        await h.until(async () => (await mark.call('guests')).guests.length > 0, 60000)
        const [plea] = (await mark.call('guests')).guests
        check('просьба дошла', plea !== undefined)
        await mark.call('guests.accept', { address: plea.address })
        check('нас приняли — чат появился сам', (await see({ exact: 'Марк' }, 60000)) !== null && (await gone('ask')))

        // Камера
        await tap('add-button')
        await tap('new-chat-button')
        // Комната такая, какой её оставила прошлая проверка: снимаем код со стены и отходим от неё
        const walk = (macro) => adb(['emu', 'automation', 'play', path.join(path.dirname(ADB), '..', 'emulator', 'resources', 'macros', macro)])
        if (process.argv.includes('--scene')) {
          adb(['emu', 'virtualscene-image', 'wall'])
          walk('Reset_position')
        }
        await tap('new-chat-scan')
        await allow()
        await h.sleep(5000)
        check('разрешили — вид с камеры открылся', (await see('qr-scan', 1000)) !== null && (await see('qr-camera-error', 500)) === null)
        shot('46-камера')
        if (process.argv.includes('--scene')) {
          const wall = path.join(root, 'wall.png')
          fs.writeFileSync(wall, qrPng(address))
          adb(['emu', 'virtualscene-image', 'wall', wall])
          walk('Walk_to_image_room')
          check('код прочитан камерой', (await gone('qr-scan', 40000)) && (await need('new-chat-address')).text === address)
          shot('47-код-камерой')
        } else await tap('back')
        await toList()

        // Отключить
        await tap('add-button')
        await tap('invite-button')
        await reveal('kot-invite-stop')
        await reveal('kot-invite-stop-yes')
        check('приглашение отключено', (await see('kot-invite-make', 10000)) !== null)
      } finally {
        await vera.close().catch(() => {})
        await mark.close().catch(() => {})
      }
    })

    await part(16, 'Ссылки, превью и набор стикеров', async () => {
      const last = async () => (await feed(chat.id)).at(-1)
      await toPeer()
      // В браузер Kot отдаёт только адрес: важно, что именно этот. Открылось ли окно выбора или сам браузер — всё равно
      const opened = async (address) => h.until(async () => shell('dumpsys activity activities | grep -E "dat=https?://"', { quiet: true }).includes(address), 15000)
      // Браузер открывается не сразу, и лишнее «Назад» увело бы Kot из чата: вместо него Kot просто зовут на экран
      const fromBrowser = async () => {
        await h.sleep(1500)
        open()
        await need('chat')
      }
      await pc('msg.send', { id: chat.id, text: 'Смотри: https://example.com/cat', preview: { url: 'https://example.com/cat', title: 'Манул Тимофей', text: 'Спит в коробке', image: { data: FACE } } })
      check('ссылка с компьютера пришла карточкой', (await see('message-preview', 40000)) !== null && (await see({ text: 'Манул Тимофей' })) !== null)
      await h.sleep(800)
      shot('60-ссылка')
      await tap('message-preview')
      check('нажатие на карточку открывает страницу в браузере', await opened('example.com'))
      await fromBrowser()
      await pc('msg.send', { id: chat.id, text: 'https://example.org/' })
      await tap({ id: 'message-text', text: 'example.org' }, 40000)
      check('нажатие на ссылку в тексте — тоже', await opened('example.org'))
      await fromBrowser()

      // Kot ждёт страницу восемь секунд. Если она и компьютеру не ответила за три, проверялась бы сеть, а не Kot
      const answers = (at) => fetch('https://' + at, { method: 'HEAD', signal: AbortSignal.timeout(3000) }).then(() => true, () => false)
      let site = null
      for (const one of PAGES) if (site === null && (await answers(one.page))) site = one
      if (site !== null) {
        const { page } = site
        // Картинки у обеих страниц на другом сервере, и открывается он не всегда: тогда должен прийти один заголовок
        const pictures = await answers(site.pictures)
        await type('message-input', 'Look: ' + page)
        check('над строкой ввода встало превью страницы', (await see('link-preview', 25000)) !== null)
        await h.sleep(500)
        shot('61-превью')
        await lower()
        await tap('send')
        const got = await h.until(async () => (await last()).text === 'Look: ' + page, 30000)
        const { pos, preview } = await last()
        const titled = got && preview !== null && site.title.test(preview.title)
        check(pictures ? 'на компьютер пришли заголовок и картинка' : 'сервер картинок не отвечает — пришёл хотя бы заголовок', titled && (!pictures || preview.image !== null), JSON.stringify(preview))
        const picture = preview === null || preview.image === null ? null : Buffer.from(await pc('preview.read', { id: chat.id, pos }), 'base64')
        if (pictures) check('картинка — небольшой JPEG', picture !== null && picture.readUInt16BE(0) === 0xffd8 && picture.length <= 48 * 1024 && Math.max(preview.image.width, preview.image.height) <= 560, picture && picture.length)
        await h.sleep(1500)
        shot('62-своя-ссылка')
        await type('message-input', page)
        await tap('link-preview-refuse', 25000)
        check('от превью отказались — полоски нет', await gone('link-preview', 5000))
        await lower()
        await tap('send')
        // Клавиатура Android 16 сама ставит первую букву заглавной
        check('и ушла ссылка без него', (await h.until(async () => (await last()).text.toLowerCase() === page.toLowerCase(), 30000)) && (await last()).preview === null)
      } else console.log('       интернета нет или он еле отвечает: превью настоящей страницы не проверено')

      await pc('msg.send', { id: chat.id, text: '🐱 Стикер: Привет' })
      await tap('message-sticker', 40000)
      check('нажатие на стикер открыло его набор', (await see('sticker-set')) !== null)
      await h.sleep(1000)
      shot('63-набор')
      await tap('sticker-love')
      check('выбранный из набора ушёл, набор закрылся', (await h.until(async () => (await last()).mine === false && (await last()).text.startsWith('🐱 Стикер: '), 30000)) && (await gone('sticker-set', 5000)))
    })

    await part(17, 'Свои гифки', async () => {
      const last = async () => (await feed(chat.id)).at(-1)
      await toPeer()
      // Плитка гифки: testID — «gif-» и её место в журнале «Сохранённых»
      const tiles = () => screen().filter((one) => /^gif-[0-9a-f]+:\d+$/.test(one.id) && visible(one))
      const press = (node, long = false) => shell(long ? `input swipe ${middle(node).join(' ')} ${middle(node).join(' ')} 700` : 'input tap ' + middle(node).join(' '))
      const bytesOf = async (pos) => Buffer.from((await pc('picture.read', { id: chat.id, pos })).data, 'base64')
      const openShelf = async () => {
        if ((await see('gif-grid', 1500)) !== null) return
        if ((await see('stickers', 500)) === null) await tap('stickers-button')
        await tap('panel-gifs')
        await need('gif-grid')
      }
      // Галерея с Android 13 имён не говорит и даёт последнее по времени: файл кладётся прямо перед выбором
      const fromGallery = async (bytes, name) => {
        put(bytes, 'DCIM/Camera/' + name + '.gif')
        await h.sleep(1000)
        await openShelf()
        await tap('gif-add')
        await choosePhoto(name)
      }

      const gif = h.blinkingGif()
      // С подписью: по ней на телефоне видно, что дошла именно эта
      await pc('picture.send', { id: chat.id, data: gif.toString('base64'), mime: 'image/gif', width: 64, height: 64, text: 'Loop for you' })
      await need({ id: 'message-text', text: 'Loop for you' }, 40000)
      // «В гифки» есть только у скачанной
      await h.sleep(3000)
      await hold({ id: 'message-text', text: 'Loop for you' })
      check('у гифки в меню есть «В гифки»', (await see('menu-keep-gif')) !== null)
      shot('64-меню-гифки')
      await tap('menu-keep-gif')
      await openShelf()
      check('гифка встала в свои', await h.until(async () => tiles().length === 1, 20000))
      await h.sleep(1200)
      shot('65-гифки')
      const colors = new Set()
      for (let i = 0; i < 12 && colors.size < 2; i++) {
        const [red, , blue] = pixel(middle(tiles()[0]))
        colors.add(red > blue ? 'красный' : 'синий')
        await h.sleep(170)
      }
      check('и в панели она шевелится', colors.size === 2, [...colors].join())
      const sent = (await last()).pos
      press(tiles()[0])
      check(
        'нажатие отправило её: на компьютер пришла та же гифка',
        (await h.until(async () => { const one = await last(); return one.pos > sent && one.mine === false && one.image !== null && one.image.mime === 'image/gif' && one.image.state === 'ready' }, 60000)) && (await bytesOf((await last()).pos)).equals(gif)
      )

      // Из галереи: та же не ложится, другая ложится первой
      await fromGallery(gif, 'kot-loop')
      check('та же гифка из галереи второй раз не ложится', (await see({ id: 'chat-error', text: 'уже есть' }, 20000)) !== null && tiles().length === 1)
      await fromGallery(h.blinkingGif([160, 20, 20], [20, 160, 60]), 'kot-dance')
      check('другая из галереи легла', await h.until(async () => tiles().length === 2, 30000))
      shot('66-две-гифки')

      press(tiles()[0], true)
      check('долгое нажатие спрашивает, убрать ли', (await see('gif-remove-menu')) !== null)
      shot('67-убрать')
      await tap('gif-remove-confirm')
      check('убранной в панели больше нет', await h.until(async () => tiles().length === 1, 20000))
      await back()
      await gone('stickers', 5000)
    })

    await part(23, 'Свои стикеры', async () => {
      const OWN = '🐱 Свой стикер'
      // Стикер из коллекции в ленте. Встроенный описан с названием: «Стикер «Привет»»
      const STICKER = { id: 'message-sticker', desc: 'Стикер' }
      const last = async () => (await feed(chat.id)).at(-1)
      await toPeer()
      // Плитка стикера: testID — «own-sticker-» и его место в журнале «Сохранённых»
      const tiles = () => screen().filter((one) => /^own-sticker-[0-9a-f]+:\d+$/.test(one.id) && visible(one))
      const press = (node, long = false) => shell(long ? `input swipe ${middle(node).join(' ')} ${middle(node).join(' ')} 700` : 'input tap ' + middle(node).join(' '))
      const bytesOf = async (pos) => Buffer.from((await pc('picture.read', { id: chat.id, pos })).data, 'base64')
      const openShelf = async () => {
        if ((await see('own-sticker-grid', 1500)) !== null) return
        if ((await see('stickers', 500)) === null) await tap('stickers-button')
        await tap('panel-stickers')
        await tap('shelf-own')
        await need('own-sticker-grid')
      }
      const fromGallery = async (bytes, name) => {
        put(bytes, 'DCIM/Camera/' + name + '.png')
        await h.sleep(1000)
        await openShelf()
        await tap('own-sticker-add')
        await choosePhoto(name)
      }
      // На компьютер пришло новое, и это стикер: картинка скачана
      const came = (after) => h.until(async () => { const one = await last(); return one.pos > after && one.mine === false && one.text === OWN && one.image !== null && one.image.state === 'ready' }, 60000)

      await openShelf()
      check('пока своих нет, вкладка говорит, как их добавить', (await see('own-sticker-empty', 5000)) !== null)
      await back()

      const disc = discPng(400, 300, [232, 60, 60])
      await pc('stickers.add', { data: disc.toString('base64'), width: 400, height: 300 })
      const [mine] = await pc('stickers.list')
      await pc('stickers.send', { id: chat.id, chat: mine.chat, pos: mine.pos, reply: null })
      const sticker = await need(STICKER, 40000)
      check('стикер собеседника стоит без подписи', !screen().some((one) => one.text.includes('Свой стикер')))
      await h.sleep(1500)
      shot('68-свой-стикер')
      // Угол рисунка прозрачный: там фон чата, а посередине — сам рисунок
      const [left, top, right, bottom] = sticker.box
      const inside = pixel([Math.round((left + right) / 2), Math.round((top + bottom) / 2)])
      const corner = pixel([left + 6, top + 6])
      check('рисунок виден, а прозрачное в нём прозрачно', inside[0] > 190 && inside[1] < 110 && !(corner[0] > 190 && corner[1] < 110) && corner.some((value) => value > 40), JSON.stringify([inside, corner]))

      await tap(STICKER)
      check('нажатие предлагает добавить его к себе', (await see('take-sticker-add', 8000)) !== null)
      await h.sleep(1200)
      shot('69-добавить-к-себе')
      await tap('take-sticker-add')
      await openShelf()
      check('стикер встал в свои', await h.until(async () => tiles().length === 1, 20000))
      await h.sleep(1200)
      shot('70-свои-стикеры')
      const sent = (await last()).pos
      press(tiles()[0])
      check('нажатие отправило его: на компьютере та же картинка', (await came(sent)) && (await bytesOf((await last()).pos)).equals(disc))

      // Из галереи: уменьшается, прозрачное остаётся; без прозрачного — JPEG
      await fromGallery(discPng(900, 600, [40, 120, 220]), 'kot-ball')
      check('картинка из галереи легла в свои', await h.until(async () => tiles().length === 2, 30000))
      let before = (await last()).pos
      press(tiles()[0])
      await came(before)
      const small = await bytesOf((await last()).pos)
      const seen = (await last()).image
      check('она уменьшена до 512 и осталась прозрачной', seen.mime === 'image/png' && seen.width === 512 && seen.height === 341 && small[25] === 6, JSON.stringify([seen.mime, seen.width, seen.height, small[25]]))
      await fromGallery(discPng(300, 300, [40, 160, 80], true), 'kot-coin')
      await h.until(async () => tiles().length === 3, 30000)
      before = (await last()).pos
      press(tiles()[0])
      await came(before)
      check('рисунок без прозрачного ушёл в JPEG', (await last()).image.mime === 'image/jpeg', (await last()).image.mime)
      shot('71-три-стикера')

      // Стикер уже свой: по нажатию — все свои
      await back()
      await gone('stickers', 5000)
      await tap(STICKER)
      check('стикер, который уже есть, открывает свои', (await see('own-stickers', 8000)) !== null && (await h.until(async () => tiles().length === 3, 10000)))
      await h.sleep(1200)
      shot('72-уже-свой')
      await back()

      await hold(STICKER)
      check('в меню — «В мои стикеры», а «Изменить» и «Копировать текст» нет', (await see('menu-keep-sticker', 5000)) !== null && !screen().some((one) => one.id === 'menu-edit' || one.id === 'menu-copy' || one.id === 'menu-keep-gif'))
      await back()

      await openShelf()
      await h.until(async () => tiles().length === 3, 10000)
      press(tiles()[0], true)
      check('долгое нажатие спрашивает, убрать ли', (await see('own-sticker-remove-menu')) !== null)
      await tap('own-sticker-remove-confirm')
      check('убранного в панели больше нет', await h.until(async () => tiles().length === 2, 20000))
      await back()
      await gone('stickers', 5000)
    })

    await part(18, 'Упоминания и о чём уведомлять', async () => {
      const group = await pc('groups.create', { title: 'Ночной дозор', people: [address] })
      const toList = async () => {
        for (let i = 0; i < 4 && !screen().some((one) => one.id === 'settings-button'); i++) await back()
        await need('settings-button')
      }
      const toGroup = async () => {
        if ((await see({ id: 'chat-header', text: '' }, 1000)) === null || (await see({ exact: 'Ночной дозор' }, 1000)) === null) {
          await toList()
          await tap({ exact: 'Ночной дозор' })
        }
        await need('chat')
      }
      const said = (text) => pc('msg.send', { id: group.id, text })
      const told = (text) => notices().some((one) => one.title.startsWith('Ночной дозор') && one.text === text)
      const last = async () => (await feed(group.id)).at(-1)
      const away = async () => {
        key('HOME')
        await h.sleep(1500)
      }
      await toList()
      await tap({ exact: 'Ночной дозор' }, 40000)
      await tap('group-invite-yes', 30000)
      await need('message-input', 60000)
      const me = async () => (await pc('chats.list')).find((one) => one.id === group.id).group.people.find((one) => one.address === address)
      check('компьютер знает, как упомянуть телефон', await h.until(async () => { const one = await me(); return one !== undefined && one.member && one.joined && one.tag !== null }, 60000), JSON.stringify(await me()))
      const { tag } = await me()

      // Подсказка имён
      await type('message-input', '@')
      check('набрали «@» — над полем подсказка: Барсик, @all и @here', (await see('mention-list', 10000)) !== null && ['mention-Барсик', 'mention-all', 'mention-here'].every((id) => screen().some((one) => one.id === id)))
      shot('68-подсказка')
      await tap('mention-Барсик')
      check('нажатие поставило имя в поле, подсказка ушла', (await need('message-input')).text.trim() === '@Барсик' && (await gone('mention-list', 5000)), (await need('message-input')).text)
      shell("input text 'come%shere'")
      await h.sleep(500)
      await tap('send')
      check('на компьютер пришло сообщение, которое его зовёт', await h.until(async () => { const one = await last(); return one.text === '@Барсик come here' && one.call === 'me' }, 30000), JSON.stringify(await last()))
      await lower()
      await said(tag + ', иду! @Барсик, жди. @all, ужин')
      await need({ text: ', иду!' }, 30000)
      await h.sleep(800)
      shot('69-упоминания')

      // Только когда зовут
      await toList()
      await hold({ exact: 'Ночной дозор' })
      check('меню чата: частое вверху, под «Уведомления…» — что выбрано', inOrder(['chat-menu-pin', 'chat-menu-notify', 'chat-menu-info', 'chat-menu-leave']) && (await see({ exact: 'Обо всех сообщениях' }, 1000)) !== null)
      shot('70-меню-чата')
      await tap('chat-menu-notify')
      check('у группы три выбора', ['notify-all', 'notify-mentions', 'notify-none'].every((id) => screen().some((one) => one.id === id)))
      await h.sleep(500)
      shot('70-о-чём-уведомлять')
      await tap('notify-mentions')
      await gone('chat-notify', 5000)
      await away()
      await said('Просто разговор')
      await h.sleep(6000)
      check('выбрано «когда зовут»: о простом сообщении уведомления нет', !told('Барсик: Просто разговор'), JSON.stringify(notices()))
      const call = tag + ', ты на посту?'
      await said(call)
      check('позвали по имени — уведомление есть', await h.until(() => told('Барсик: ' + call), 30000), JSON.stringify(notices()))
      open()
      await toList()
      check('в списке у группы «@» и число', (await see('chat-called', 10000)) !== null && (await see('chat-unread')) !== null)
      await h.sleep(500)
      shot('71-зовут')

      // Звали выше видимого: полоса над лентой ведёт к сообщению
      for (let i = 1; i <= 30; i++) await said('Строка ' + i)
      await h.sleep(4000)
      await tap({ exact: 'Ночной дозор' })
      check('открыли — полоса «Вас здесь звали»', (await see('missed-calls', 15000)) !== null)
      shot('72-звали')
      await tap('missed-calls-show')
      check('«Показать» прокрутило к сообщению, полосы больше нет', (await see({ text: 'ты на посту?' }, 15000)) !== null && (await gone('missed-calls', 5000)))
      await h.sleep(500)
      shot('73-показано')

      await toList()
      await hold({ exact: 'Ночной дозор' })
      await tap('chat-menu-notify')
      await tap('notify-none')
      await gone('chat-notify', 5000)
      await away()
      await said('@all тревога')
      await h.sleep(6000)
      check('выбрано «ни о чём»: молчит, даже когда зовут всех', !told('Барсик: @all тревога'), JSON.stringify(notices()))
      open()
      await toList()
      await h.sleep(500)
      shot('74-без-уведомлений')
      await toGroup()
      check('сообщение на месте', (await see({ text: 'тревога' }, 20000)) !== null)
    })

    // Кто пишет телефону со стороны. Пока телефон сам по себе — компьютер. Подключённому к нему компьютер уже не чужой:
    // тогда пишет третья, Анна, а телефон у человека второе устройство
    let anna = null
    const stranger = async (text) => {
      if (!paired) return pc('msg.send', { id: chat.id, text })
      if (anna === null) {
        const dir = path.join(root, 'anna')
        fs.mkdirSync(dir)
        const app = fakePhone(dir, { bootstrap, deviceName: 'Анна' })
        await app.host.start()
        ok(await app.ask('setup', 'create'))
        const talk = ok(await app.ask('request', 'chats.create', { address: (await pc('profile')).address }))
        const invite = ok(await app.ask('request', 'chats.invite', { id: talk.id }))
        await pc('chats.join', { invite })
        anna = { app, id: talk.id }
      }
      return ok(await anna.app.ask('request', 'msg.send', { id: anna.id, text }))
    }

    await part(19, '«Не беспокоить» и запрет Android', async () => {
      const toSettings = async () => {
        // Плашка о сообщении закрывает кнопку настроек, а «Назад» до того, как окно открылось, закроет его снова
        if (!topIsKot()) {
          await h.sleep(7000)
          open()
          await h.until(() => topIsKot() && screen().some((one) => ['chats', 'chat', 'settings'].includes(one.id)), 20000)
        }
        for (let i = 0; i < 5 && !screen().some((one) => one.id === 'settings-button'); i++) await back()
        await tap('settings-button')
        await need('open-background')
      }
      const setState = async (state) => {
        await toSettings()
        await tap('open-profile')
        await pick('state-' + state)
        await h.sleep(1000)
        await back()
      }
      // Окно убрали, собеседник написал: каким пришло уведомление
      const arrive = async (text, ms = 30000) => {
        key('HOME')
        await h.sleep(1500)
        await stranger(text)
        let note
        await h.until(() => (note = notices().find((one) => one.text === text)) !== undefined, ms)
        return note
      }
      const loud = await arrive('Обычное')
      check('обычное сообщение: уведомление со звуком', loud !== undefined && !loud.silent, JSON.stringify(notices()))

      await setState('dnd')
      check('в настройках сказано про «Не беспокоить»', (await see({ text: 'без звука' }, 5000)) !== null)
      shot('75-не-беспокоить')
      const calm = await arrive('Потише')
      check('«Не беспокоить»: уведомление есть, но без звука', calm !== undefined && calm.silent, JSON.stringify(notices()))
      shell('cmd statusbar expand-notifications')
      await h.sleep(2500)
      shot('76-уведомление-без-звука')
      shell('cmd statusbar collapse')
      await setState('online')
      const again = await arrive('Погромче')
      check('снова «В сети»: уведомление опять со звуком', again !== undefined && !again.silent, JSON.stringify(notices()))

      // Уведомления Kot выключили в настройках Android. Сам переключатель у каждой версии назван по-своему
      const flip = async () => {
        const node = await either([{ text: 'All Kot notifications' }, { text: 'Show notifications' }, { exact: 'On' }, { exact: 'Off' }], 15000)
        if (node === null) throw new Error('Не нашёлся переключатель уведомлений')
        shell('input tap ' + middle(node).join(' '))
        await h.sleep(1500)
      }
      shell('am start -a android.settings.APP_NOTIFICATION_SETTINGS --es android.provider.extra.APP_PACKAGE ' + APP)
      await flip()
      shot('77-android-выключил')
      key('HOME')
      await toSettings()
      check('в настройках сказано, что Android не показывает уведомления', (await see({ text: 'Android не показывает' }, 5000)) !== null)
      await pick('open-background')
      check('и внутри — с кнопкой', (await see('notices-settings', 5000)) !== null)
      shot('78-уведомления-запрещены')
      await tap('notices-settings')
      await flip()
      await back()
      check('разрешили и вернулись — предупреждение ушло', await gone('notices-settings', 10000))
      shot('79-уведомления-разрешены')
      const last = await arrive('Теперь видно')
      check('и сообщение снова видно', last !== undefined, JSON.stringify(notices()))
      await toSettings()
      await back()
    })

    await part(20, 'Телефон спал', async () => {
      // Процессор эмулятора не засыпает. Замерший процесс — то же самое для Kot: часы ядра стоят, на пакеты никто
      // не отвечает, и собеседник теряет связь
      await stranger('Перед сном')
      // Kot у собеседника запущен давно, и искать он перестал. Пока он искал, встречу после сна мог устроить и он,
      // а проверяем мы телефон
      const { _seek } = Messenger.prototype
      Messenger.prototype._seek = () => {}
      const halt = (how) => { const one = pid(); shell(`run-as ${APP} kill -${how} ${one} 2>/dev/null || su 0 kill -${how} ${one}`) }
      key('HOME')
      await h.sleep(1500)
      halt('STOP')
      await h.sleep(75000)
      await stranger('Пока ты спал')
      await h.sleep(5000)
      check('пока процесс стоит, уведомления нет', !notices().some((one) => one.text === 'Пока ты спал'))
      halt('CONT')
      const woke = Date.now()
      const told = await h.until(() => notices().some((one) => one.text === 'Пока ты спал'), 240000)
      check('проснулся — сообщение пришло за полминуты', told && Date.now() - woke < 30000, 'прошло ' + Math.round((Date.now() - woke) / 1000) + ' с' + (told ? '' : ', так и не пришло'))
      console.log('       после пробуждения: ' + ((Date.now() - woke) / 1000).toFixed(1) + ' с')
      Messenger.prototype._seek = _seek
    })

    await part(21, 'Язык', async () => {
      // Часть 20 оставляет Kot свёрнутым
      open()
      // Русские надписи на экране, кроме чужих слов: имени, букв в его кружке, сообщений и названия языка
      const russian = () => screen().filter((one) => visible(one) && !/^[А-ЯЁ]{1,2}$/.test(one.text) && /[а-яё]/i.test(one.text + one.desc) && !/Барсик|Русский|как в системе|Мяу|Манул, он же|Привет|Перед сном|Пока ты спал/i.test(one.text + one.desc) && !/message|chat-row|chat-item/.test(one.id)).map((one) => one.text || one.desc)
      const choose = async (id) => {
        for (let i = 0; i < 4 && (await see('settings-button', 1500)) === null; i++) await back()
        await tap('settings-button')
        await pick('open-look')
        await pick(id)
      }
      await choose('language-en')
      // Окно загрузилось заново: снова список чатов, а Kot под ним не перезапускался
      check('язык сменили — окно загрузилось заново, чаты на месте', (await see('settings-button', 40000)) !== null && (await see({ exact: 'Барсик' }, 20000)) !== null)
      await h.sleep(1500)
      shot('60-английский-чаты')
      const left = russian()
      await tap('settings-button')
      await h.sleep(800)
      left.push(...russian())
      shot('60-английский-настройки')
      for (const id of ['open-profile', 'open-background', 'open-look']) {
        await pick(id)
        await h.sleep(800)
        left.push(...russian())
        shot('60-английский-' + id)
        await back()
      }
      check('русских надписей в списке и в настройках нет', left.length === 0, [...new Set(left)].slice(0, 6).join(' | '))
      await back()
      await tap('add-button')
      await tap('join-button')
      await type('join-invite', 'nonsense')
      await tap('join-submit')
      const error = await see('dialog-error', 10000)
      check('ядро отказывает по-английски', error !== null && !/[а-яё]/i.test(error.text) && russian().length === 0, JSON.stringify(error) + ' ' + russian().join(' | '))
      for (let i = 0; i < 4 && (await see('settings-button', 1500)) === null; i++) await back()

      key('HOME')
      await h.sleep(1500)
      await stranger('🐱 Стикер: Привет')
      const told = await h.until(() => notices().some((one) => /Sticker: /.test(one.text)), 60000)
      check('уведомления по-английски: и о стикере, и постоянное', told && notices().every((one) => !/[а-яё]/i.test(one.text + one.buttons.join(''))), JSON.stringify(notices()))
      shell('am force-stop ' + APP)
      open()
      await need('settings-button', 60000)
      await tap('settings-button')
      await h.sleep(800)
      check('после перезапуска Kot по-прежнему английский', russian().length === 0, russian().join(' | '))
      await back()
      await choose('language-system')
      check('«как в системе» вернул русский', (await see('settings-button', 40000)) !== null && (await h.until(() => screen().some((one) => /[а-яё]/i.test(one.desc)), 15000)))
      await tap({ exact: 'Барсик' })
      await pc('msg.send', { id: chat.id, text: 'Язык тот же' })
      check('переписка после двух смен языка идёт', (await see({ text: 'Язык тот же' }, 40000)) !== null)
      await back()
      // Никто ничего не выбирал, а система и правда английская
      const restart = async (options) => {
        configure({ bootstrap, tone: 440, ...options })
        shell('am force-stop ' + APP)
        open()
        await need('settings-button', 60000)
      }
      await restart({ systemLanguage: undefined })
      await tap('settings-button')
      await h.sleep(800)
      check('в английской системе Kot английский сам', russian().length === 0, russian().join(' | '))
      // Так выглядит телефон, обновившийся с версии, где языка ещё не выбирали: записи о нём нет, а личность есть
      shell('am force-stop ' + APP)
      shell(`run-as ${APP} sed -i '/name="language"/d' shared_prefs/kot.xml`)
      await restart({ systemLanguage: undefined })
      await tap('settings-button')
      check('кто пользовался Kot раньше, остаётся с русским и в английской системе', (await see({ text: 'Мой адрес' }, 20000)) !== null, russian().length + ' надписей')
      await restart()
    })

    // Долгое: идёт, только если его назвать
    await part(24, 'Крупный шрифт и телефон на боку', async () => {
      const { id: neighbours } = await pc('groups.create', { title: 'Соседи по даче и их коты', people: [address] })
      await toChats()
      await tap({ text: 'Соседи по даче' }, 30000)
      await tap('group-invite-yes')
      await need('message-input', 60000)
      await pc('msg.send', { id: neighbours, text: 'Завтра в шесть у пруда, рыбу берите с собой' })
      await need({ text: 'Завтра в шесть' }, 30000)
      await lower()
      await toChats()
      const NEIGHBOURS = { text: 'Соседи по даче' }
      // Меню и чат открывают строкой списка, а она бывает ниже края
      const toNeighbours = async (place) => {
        const row = await roll(NEIGHBOURS)
        check(place + ': до чатов можно долистать', row !== null)
        return row
      }
      const HEAD = ['me-button', 'search-button', 'settings-button', 'add-button']
      const CHAT = ['chat-header', 'chat-find-open', 'call-button', 'stickers-button', 'message-input', 'attach-button', 'voice-record']
      let three = false
      try {
        for (const scale of ['1.3', '2.0']) {
          shell('settings put system font_scale ' + scale)
          await h.sleep(3500) // Android пересоздаёт окно, и Kot открывается со списка чатов
          await need('chats', 30000)
          await h.sleep(1500)
          whole('список чатов, шрифт ×' + scale, HEAD)
          tidy('список чатов, шрифт ×' + scale)
          shot('80-список-' + scale)
          await tap('add-button')
          await need('add-menu')
          tidy('«+», шрифт ×' + scale)
          shot('80-плюс-' + scale)
          await back()
          await toNeighbours('список чатов, шрифт ×' + scale)
          shot('80-список-ниже-' + scale)
          await hold(NEIGHBOURS)
          await need('chat-menu')
          tidy('меню чата, шрифт ×' + scale)
          shot('80-меню-чата-' + scale)
          await back()
          await tap(NEIGHBOURS)
          await need('message-text')
          await h.sleep(800)
          whole('чат, шрифт ×' + scale, CHAT)
          shot('80-чат-' + scale)
          await hold({ text: 'Завтра в шесть' })
          await need('message-menu')
          tidy('меню сообщения, шрифт ×' + scale)
          shot('80-меню-сообщения-' + scale)
          await back()
          await tap('stickers-button')
          await need('stickers')
          await h.sleep(800)
          whole('смайлики, шрифт ×' + scale, ['panel-emoji', 'panel-stickers', 'panel-gifs', 'emoji-erase', 'emoji-tab-faces', 'emoji-tab-icq', 'message-input'])
          shot('80-смайлики-' + scale)
          await tap('panel-stickers')
          await need('shelf-manul')
          whole('стикеры, шрифт ×' + scale, ['shelf-manul', 'shelf-own', 'message-input'])
          shot('80-стикеры-' + scale)
          await tap('panel-emoji')
          await back()
          await toChats()
          await tap('settings-button')
          await need('my-address')
          tidy('настройки, шрифт ×' + scale)
          shot('80-настройки-' + scale)
          await back()
        }
        shell('settings put system font_scale 1.0')
        await h.sleep(3500)

        // Кнопки Android на всех телефонах стоят тогда сбоку, если их три. Полоска для жестов остаётся внизу
        three = buttons(true)
        await h.sleep(3000)
        for (const side of [1, 3]) {
          open()
          await need('chats', 30000)
          await turn(side)
          const place = side === 1 ? 'на левом боку' : 'на правом боку'
          const [left, top, right, bottom] = systemBar()
          check(place + ': кнопки Android встали сбоку', right > left && right - left < bottom - top, 'от ' + left + ' до ' + right + ' из ' + shown()[0])
          whole('список чатов ' + place, HEAD)
          tidy('список чатов ' + place)
          shot('81-список-' + side)
          await toNeighbours('список чатов ' + place)
          shot('81-список-ниже-' + side)
          await tap(NEIGHBOURS)
          await need('message-text')
          await h.sleep(800)
          whole('чат ' + place, CHAT)
          shot('81-чат-' + side)
          await tap('stickers-button')
          await need('stickers')
          await h.sleep(800)
          whole('смайлики ' + place, ['message-input', 'panel-emoji', 'panel-gifs', 'emoji-erase', 'emoji-tab-faces', 'emoji-tab-icq', 'emoji-item'])
          even('смайлики ' + place, 'emoji-item')
          shot('81-смайлики-' + side)
          await back()
          await hold({ text: 'Завтра в шесть' })
          const { box } = await need('message-menu')
          const free = left > 0 ? [0, left] : [right, shown()[0]]
          // С запасом: важно, что панель не прижата к краю, а не точная середина
          check('меню сообщения ' + place + ': панель посередине', Math.abs(box[0] + box[2] - free[0] - free[1]) < shown()[0] * 0.06, box + ' в ' + free)
          tidy('меню сообщения ' + place)
          shot('81-меню-' + side)
          await back()
          await toChats()
          await turn(0)
        }
      } finally {
        shell('settings put system font_scale 1.0')
        shell('settings put system user_rotation 0')
        buttons(three)
        await h.sleep(3000)
      }
      open()
      check('всё вернули — Kot на месте', (await see('chats', 30000)) !== null && (await roll('chat-item')) !== null)
    })

    // Оформление решает, какой сегодня день, по часам телефона: они здесь переставляются, а в конце возвращаются.
    // Куски друг от друга не зависят: KOT_NEWYEAR=look,lock,night
    await part(25, 'Новогоднее оформление', async () => {
      const wanted = (process.env.KOT_NEWYEAR || 'look,lock,night').split(',')
      const own = shell('settings get global auto_time').trim()
      const zone = shell('date +%z').trim().replace(/(\d\d)$/, ':$1')
      const setTime = (ms) => shell('cmd alarm set-time ' + ms)
      // at — '2026-12-31T23:59:30', по местному времени телефона
      const clock = (at) => {
        shell('settings put global auto_time 0')
        setTime(Date.parse(at + zone))
      }
      // Kot запускается заново уже в этот день
      const live = async (at) => {
        shell('am force-stop ' + APP)
        clock(at)
        open()
        await need('chats', 60000)
        await need({ exact: 'Барсик' }, 30000)
      }
      const winter = () => screen().some((one) => one.id === 'new-year-hat')
      const recall = (name) => (new RegExp(`name="${name}">([^<]*)<`).exec(shell(`run-as ${APP} cat shared_prefs/kot.xml`)) || [])[1]
      const openLook = async () => {
        await toChats()
        await tap('settings-button')
        await pick('open-look')
        await need('theme-system')
      }
      // Кадр ленты без шапки телефона: в ней свои часы
      const frame = () => {
        const png = adb(['exec-out', 'screencap'], { binary: true })
        const [width, height] = [png.readUInt32LE(0), png.readUInt32LE(4)]
        const line = width * 4
        const start = png.length - line * height
        return png.subarray(start + line * Math.round(height * 0.14), start + line * Math.round(height * 0.8))
      }
      // Новый чат открыт, и в нём идёт снег: пока fn смотрит на экран, читает его ScreenDump.java. uiautomator ждал бы
      // тишины, то есть пока снег не повиснет
      const inSnow = async (fn) => {
        reader(true)
        try {
          await tap({ exact: 'Барсик' })
          await fn()
          await toChats()
        } finally {
          reader(false)
        }
      }
      const looks = async () => {
        shot('85-оформление')
        await toChats()
        check('на «Kot» шапка', winter())
        shot('85-список')
        await inSnow(async () => {
          await need('message-text')
          await h.sleep(1000)
          const falling = [frame()]
          await h.sleep(1000)
          falling.push(frame())
          shot('85-чат')
          check('в чате идёт снег', !falling[0].equals(falling[1]))
          await hold({ text: 'Hello from the phone' })
          check('нажатия достаются сообщениям, а не снегу', (await see('message-menu', 5000)) !== null)
          await back()
          await h.sleep(10000)
          const lying = [frame()]
          shell(`dumpsys gfxinfo ${APP} reset`)
          await h.sleep(2500)
          const drawn = Number((/Total frames rendered: (\d+)/.exec(shell('dumpsys gfxinfo ' + APP)) || [])[1])
          lying.push(frame())
          shot('85-чат-снег-повис')
          check('через десять секунд снег повис, и экран не рисуется вовсе', lying[0].equals(lying[1]) && drawn <= 1, 'кадров за 2,5 секунды: ' + drawn)
        })
        for (const theme of ['dark', 'manul', 'busya']) {
          await openLook()
          await tap('theme-' + theme)
          await toChats()
          await inSnow(async () => {
            await need('message-text')
            await h.sleep(2000)
            shot('85-чат-' + theme)
          })
        }
        await openLook()
        await tap('theme-system')
        await reveal('new-year-snow')
        check('снег выключен, и Kot это запомнил', !(await need('new-year-snow')).checked && (await h.until(() => recall('kot.newyear.snow') === 'off', 5000)))
        await reveal('new-year-snow')
        // Крупный шрифт: шапка растёт вместе с названием
        shell('settings put system font_scale 1.5')
        await h.sleep(3500)
        await need('chats', 30000)
        await h.sleep(1500)
        shot('85-список-крупно')
        shell('settings put system font_scale 1.0')
        await h.sleep(3500)
        await toChats()
      }

      const locked = async () => {
        await tap('settings-button')
        await pick('open-passcode')
        await type('passcode-new', '2580')
        await type('passcode-repeat', '2580')
        key('BACK')
        await tap('passcode-submit')
        await need('passcode-on', 30000)
        await toChats()
        await tap('lock-button')
        await need('unlock-input')
        await keyboard()
        await h.sleep(1500)
        shot('85-замок-с-клавиатурой')
        await lower()
        await h.sleep(1200)
        const manul = await see('new-year-manul', 5000)
        shot('85-замок')
        check('над замком манул, целиком на экране', manul !== null && manul.box[1] > 0 && manul.box[2] <= shown()[0], JSON.stringify(manul && manul.box))
        await type('unlock-input', '2580')
        await need({ exact: 'Барсик' }, 60000)
        await tap('settings-button')
        await pick('open-passcode')
        await tap('passcode-remove')
        await type('passcode-current', '2580')
        await lower()
        await tap('passcode-submit')
        await gone('passcode-current')
        await toChats()
      }

      // До полуночи — почти минута: на занятом компьютере Kot запускается и дольше полуминуты
      const nights = async () => {
        await live('2026-12-31T23:59:10')
        reader(true)
        const before = screen().some((one) => one.id === 'fireworks')
        const show = await see('fireworks', 80000)
        await h.sleep(2500)
        shot('86-салют')
        check('в полночь 31 декабря салют начался сам', !before && show !== null)
        check('он кончился, а оформление осталось', (await gone('fireworks', 20000)) && winter())
        await live('2027-01-01T00:20:00')
        check('в ту же ночь второго салюта нет', (await see('fireworks', 3000)) === null && recall('kot.newyear.show') === '2027')
        reader(false)

        await live('2027-01-09T23:59:10')
        const last = winter()
        check('9 января ещё праздник, а в полночь Kot сам стал обычным', last && (await gone('new-year-hat', 80000)))
        shot('87-список-обычный')
        await openLook()
        check('и выключателей в настройках больше нет', !screen().some((one) => /^new-year/.test(one.id)))
        await toChats()
      }

      try {
        await live('2026-12-25T12:00:00')
        check('оформление выключено — шапки на «Kot» нет', !winter())
        await openLook()
        await reveal('new-year-switch')
        check('включили в «Оформлении»: рядом появился выключатель снега, и он включён', ((await see('new-year-snow', 5000)) || {}).checked === true && (await need('new-year-switch')).checked)
        if (wanted.includes('look')) await looks()
        else await toChats()
        if (wanted.includes('lock')) await locked()
        if (wanted.includes('night')) await nights()
      } finally {
        reader(false)
        shell('settings put system font_scale 1.0')
        setTime(Date.now())
        if (own !== 'null') shell('settings put global auto_time ' + own)
      }
    })

    const kit = { APP, STORE, root, chat, computer, pc, feed, configure, bootstrap, address, shell, adb, screen, see, gone, either, need, tap, hold, pick, reveal, roll, scroll, type, keyboard, lower, key, back, turn, shown, density, systemBar, buttons, covered, whole, tidy, check, shot, notices, open, toKot, points, pixel, middle, visible, media, put, scan, png, apiLevel, reader, fingers, pid, kill, cameraFalls, takePhoto, choosePhoto, inGallery, fromCamera, allow, toChats, toPeer }
    await part(26, 'Несколько фото и файлов сразу', () => photos.several(kit))
    await part(27, '«Поделиться» в Kot', () => photos.given(kit))
    await part(28, 'Картинка под пальцами и своя аватарка', () => photos.zooming(kit))
    await part(29, 'Вкладки чатов', () => photos.tabs(kit))
    await part(30, 'Новые экраны: крупный шрифт и телефон на боку', () => photos.cramped(kit))
    await part(32, 'Эмодзи и «аськины» смайлики', () => same.emoji(kit))
    await part(33, 'Поиск в чате, кто прочитал и кто поставил реакцию', () => same.finding(kit))
    await part(34, 'Свои устройства', () => same.devices(kit))
    await part(35, 'Фон чата, звуки, что нового', () => same.looks(kit))
    await part(36, 'Рисование и картинка в буфере обмена', () => same.drawing(kit))
    await part(37, 'Они же: крупный шрифт и телефон на боку', () => same.tight(kit))

    if (only !== null && only.includes(14)) await part(14, 'Большой файл и настоящая запись', async () => {
      const last = async () => (await feed(chat.id)).at(-1)
      const memory = () => Math.round(Number((/TOTAL(?: PSS)?:?\s+(\d+)/.exec(shell('dumpsys meminfo ' + APP)) || [0, 0])[1]) / 1024)
      shell(`rm -rf ${STORE}Download/*; dd if=/dev/urandom of=${STORE}Download/Big.bin bs=1048576 count=300`)
      scan('Download/Big.bin')
      const wanted = shell(`sha256sum ${STORE}Download/Big.bin`).split(' ')[0]
      const before = memory()
      await tap('attach-button')
      await tap('attach-file')
      await chooseFile('Big.bin')
      await need('attach-draft', 30000)
      const started = Date.now()
      await tap('send')
      await h.sleep(1500)
      shot('48-большой-файл')
      let peak = 0
      check('файл в 300 МБ ушёл', await h.until(async () => { peak = Math.max(peak, memory()); return (await last()).file !== null }, 300000))
      console.log(`       готовился ${Math.round((Date.now() - started) / 1000)} с; память ${before} МБ до, ${peak} МБ во время`)
      const pos = (await last()).pos
      await pc('file.fetch', { id: chat.id, pos })
      check('и целиком дошёл', await h.until(async () => (await last()).file.state === 'ready', 600000))
      const to = path.join(root, 'big.bin')
      await computer.host.call('file.export', { id: chat.id, pos, to })
      check('байт в байт', createHash('sha256').update(fs.readFileSync(to)).digest('hex') === wanted)

      // Без тона: путь через настоящую запись Android. Эмулятор запускают с -no-audio, и слышит он тишину
      configure({ bootstrap })
      const mic = middle(await need('voice-record'))
      shell('input tap ' + mic.join(' '))
      await allow()
      await h.sleep(4000)
      shell('input tap ' + mic.join(' '))
      check('запись с микрофона дошла', await h.until(async () => (await last()).voice !== null && (await last()).voice.state === 'ready', 60000))
      const { pos: at, voice } = await last()
      const sound = path.join(shots, 'тишина.webm')
      fs.writeFileSync(sound, Buffer.from((await pc('voice.read', { id: chat.id, pos: at })).data, 'base64'))
      const heard = media('voice', sound)
      check('и длина у неё верная', voice.duration > 2500 && Math.abs(heard.duration * 1000 - voice.duration) < 120, JSON.stringify({ ...heard, told: voice.duration }))
    })

    // Последней: после неё на телефоне стоит другая версия
    await part(22, 'Звонки с Kot на компьютере', () => calls({ bootstrap, address, tools: { APP, on: serial, reader, shell, see, need, tap, gone, type, back, key, check, shot, notices, screen, open, points, pick, turn, buttons, shown, covered, squeezed, allow, refuse, configure, apiLevel } }))

    await part(15, 'Новая версия Kot', async () => {
      const pair = crypto.keyPair()
      const publisher = new Publisher({ dir: path.join(root, 'release'), publicKey: pair.publicKey, bootstrap: testnet.bootstrap })
      await publisher.open()
      await publisher.start(pair)
      const code = path.join(root, 'code')
      fs.mkdirSync(code, { recursive: true })
      const release = (version, apk, notes) => {
        fs.writeFileSync(path.join(code, 'package.json'), JSON.stringify({ name: 'kot', version }))
        return publisher.publish({ code, electron: '45.0.0', apks: { 'android-x64': apk }, notes, keyPair: pair })
      }
      const installed = () => (/versionName=(\S+)/.exec(shell('dumpsys package ' + APP)) || [])[1]
      const sdk = apiLevel()
      const before = installed()
      const size = fs.statSync(NEXT).size
      try {
        // Тот же Kot новее, но подписан чужим ключом: так выглядела бы подмена
        const foreign = path.join(root, 'foreign.apk')
        const keys = path.join(root, 'foreign.jks')
        const run = (command, args) => {
          const { status, stdout, stderr } = spawnSync(`"${command}"`, args.map((arg) => `"${arg}"`), { shell: true, env: { ...process.env, JAVA_HOME: path.join(path.dirname(KEYTOOL), '..') } })
          if (status !== 0) throw new Error(path.basename(command) + ': ' + stdout + stderr)
        }
        run(KEYTOOL, ['-genkeypair', '-keystore', keys, '-storetype', 'PKCS12', '-alias', ALIAS, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '30', '-dname', 'CN=Test', '-storepass', 'test-only-1'])
        const tools = path.join(path.dirname(ADB), '..', 'build-tools')
        const newest = fs.readdirSync(tools).filter((dir) => fs.existsSync(path.join(tools, dir, 'apksigner.bat'))).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop()
        run(path.join(tools, newest, 'apksigner.bat'), ['sign', '--ks', keys, '--ks-key-alias', ALIAS, '--ks-pass', 'pass:test-only-1', '--v4-signing-enabled', 'false', '--out', foreign, NEXT])
        await release('0.98.0', foreign, 'Подмена.')
        await publisher.serve()

        // Мобильная сеть: Kot сам не качает
        shell('svc wifi disable')
        configure({ bootstrap, tone: 440, update: { key: publisher.key, reserve: null } })
        shell('am force-stop ' + APP)
        await h.sleep(4000)
        open()
        await need('chats', 60000)
        const wait = await see('update-fetch', 90000)
        check('в мобильной сети Kot сам не качает, а говорит, сколько в обновлении', wait !== null && (await see({ text: 'Телефон сейчас не в Wi-Fi' }, 2000)) !== null, JSON.stringify(wait))
        shot('50-ждём-wifi')
        const button = wait === null ? '' : screen().map((one) => one.text).find((text) => text.startsWith('Скачать ')) || ''
        const need2 = parseFloat(button.replace('Скачать ', '').replace(',', '.')) * (button.includes('КБ') ? 1024 : 1024 * 1024)
        check('и это малая часть APK: остальное берётся из того, что стоит', need2 > 0 && need2 < size / 2, button + ' из ' + (size / 1048576).toFixed(0) + ' МБ')
        console.log('       ' + button + ' из ' + (size / 1048576).toFixed(0) + ' МБ')
        await tap('update-fetch')
        check('APK с чужой подписью собран, но поставить его Kot не предлагает', (await see({ text: 'Сама она на этот телефон не встанет' }, 180000)) !== null && (await gone('update-restart', 1000)) && installed() === before)
        check('и отказал именно из-за подписи', shell('logcat -d -s Kot:W').includes('0.99.0, нужен Android 29, подпись чужая'), shell('logcat -d -s Kot:W').trim().split('\n').pop())
        shot('51-чужая-подпись')
        await tap('update-later')
        check('«Позже» прячет полосу', await gone('update-notice', 5000))

        await release('0.99.0', NEXT, 'Проверочная.')
        await tap('settings-button')
        await pick('open-update')
        check('в настройках видно, что стоит', (await see({ id: 'update-current', text: before }, 5000)) !== null)
        shell('svc wifi enable')
        await h.sleep(6000)
        for (let i = 0; i < 20 && (await see('update-restart', 5000)) === null; i++) {
          const fetch = screen().find((one) => one.id === 'update-fetch' || one.id === 'update-check')
          if (fetch !== undefined) shell('input tap ' + middle(fetch).join(' '))
        }
        check('настоящая новая версия скачана и готова', (await see({ id: 'update-title', text: 'Готова версия 0.99.0' }, 5000)) !== null)
        shot('52-готова')

        // Android просит сначала разрешить Kot ставить приложения
        await tap('update-restart')
        check('сказано, что нужно разрешение Android', (await see('update-allow', 10000)) !== null)
        shot('53-разрешение')
        const was = pid()
        await tap('update-allow')
        check('открылись настройки Android', await h.until(() => !topIsKot(), 10000))
        await h.sleep(1500)
        shot('54-настройки-android')
        await tap({ text: 'Allow from this source' }, 10000)
        await h.sleep(1500)
        console.log('       Kot при этом ' + (pid() === was ? 'работает дальше' : 'закрыт системой'))
        await back()
        if (!topIsKot()) open()
        // Процесс цел — установка продолжилась сама, закрыт — «Обновить» нажимают ещё раз. Спросить может сам Android, а где
        // есть сервисы Google — ещё и Play Защита. Сборку на проверку в Google отсюда не отправляем
        const ask = [{ exact: 'Install' }, { exact: 'INSTALL' }, { exact: 'Update' }, { exact: 'UPDATE' }, { exact: 'Scan app' }]
        const guard = (node) => node.text === 'Scan app'
        const agree = async (node) => {
          if (!guard(node)) return shell('input tap ' + middle(node).join(' '))
          await tap({ exact: 'More details' })
          await h.sleep(1000)
          // «Поставить без проверки» — ссылка в последней строке текста
          const { box } = await need({ text: 'Install without scanning' })
          const line = Math.round(density() * 10)
          shell(`input tap ${Math.round((box[0] + box[2]) / 2)} ${box[3] - line}`)
        }
        const answered = async () => {
          for (let i = 0; i < 40; i++) {
            if (installed() === '0.99.0') return null
            const node = screen().find((one) => one.id === 'update-restart' || ask.some((what) => matches(one, what)))
            if (node !== undefined && node.id !== 'update-restart') return node
            if (node !== undefined && i > 4 && i % 5 === 0) shell('input tap ' + middle(node).join(' '))
            await h.sleep(1000)
          }
          return null
        }
        let question = await answered()
        console.log('       ' + (question === null ? 'Android поставил без вопроса' : guard(question) ? 'спросила Play Защита' : 'спросил Android'))
        if (question !== null) {
          shot('55-вопрос')
          await tap(guard(question) ? { exact: "Don't install app" } : { text: /^[A-Z]+$/.test(question.text) ? 'CANCEL' : 'Cancel' })
          await h.sleep(1500)
          if (!topIsKot()) open()
          check('отказались ставить: версия ждёт, ошибки нет', (await see('update-restart', 20000)) !== null && (await see('update-error', 500)) === null && installed() === before)
          await tap('update-restart')
          for (let i = 0; i < 3 && (question = await answered()) !== null; i++) {
            await agree(question)
            await h.until(() => installed() === '0.99.0', 8000)
          }
        }
        check('новая версия встала', await h.until(() => installed() === '0.99.0', 60000), installed())
        check('Kot закрылся и позвал обратно уведомлением', await h.until(() => notices().some((one) => one.title === 'Kot обновлён до 0.99.0'), 30000), JSON.stringify(notices()))
        check('связь держит дальше, хоть его и не открывали', await h.until(service, 30000))
        shot('56-обновлён')
        await pc('msg.send', { id: chat.id, text: 'После обновления' })
        check('и сообщение приходит', await h.until(() => notices().some((one) => one.text === 'После обновления'), 60000), JSON.stringify(notices()))
        if (sdk < 31 && screen().some((one) => /^DONE$/i.test(one.text))) await tap({ text: screen().find((one) => /^DONE$/i.test(one.text)).text })
        open()
        check('личность и переписка на месте', (await see({ exact: 'Барсик' }, 60000)) !== null)
        check('Kot открыт — уведомление об обновлении ушло', await h.until(() => !notices().some((one) => one.title.startsWith('Kot обновлён')), 10000))
        await tap('settings-button')
        await pick('open-update')
        check('в настройках новая версия, и новее ничего нет', (await see({ id: 'update-current', text: '0.99.0' }, 10000)) !== null && (await see('update-none', 30000)) !== null)
        shot('57-новее-нет')
        check('файла обновления на телефоне не осталось', !shell(`run-as ${APP} ls files/kot/update`).includes('.apk'))
      } finally {
        shell('svc wifi enable')
        await publisher.close().catch(() => {})
      }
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
