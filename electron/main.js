// Главный процесс Electron. Он посредник: создаёт окно, запускает фоновый процесс с ядром
// и пересылает между ними запросы и события. Чатов, сети и диска с перепиской здесь нет.
//
// Кроме пересылки у него одна своя обязанность: хранить секрет личности и закрывать приложение код-паролем.
// Секрет шифруется защищённым хранилищем системы (electron/secretfile.js) и, если человек так решил,
// код-паролем (electron/lock.js). Он лежит файлом в папке данных. Окну секрет не выдаётся никогда.
// Пока приложение закрыто кодом, окно не получает от ядра ничего: ни ответов, ни событий.
//
// При первом запуске секрета ещё нет: человек выбирает в окне, создать новую личность
// или подключить это устройство к уже существующей (см. «первый запуск» ниже).
//
// Запуск: npm start
// Второй экземпляр на этом же компьютере: npm start -- --name b
const { app, BrowserWindow, ClipboardItem, Menu, Notification, Tray, ipcMain, clipboard, dialog, nativeTheme, net, session, powerMonitor, powerSaveBlocker, shell, utilityProcess } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawn, spawnSync } = require('child_process')
const pkg = require('../package.json')
const secretfile = require('./secretfile')
const { Lock } = require('./lock')
const { Session } = require('./session')
const { ScreenShare } = require('./screen')
const { Files } = require('./files')
const { Previews } = require('./previews')
const { Web } = require('./web')
const { Secrets, privateClipboard } = require('./secrets')
const { Toasts } = require('./toasts')
const { Banners } = require('./notices')
const { Notices } = require('../core/notices')
const { linux, dataHome, hasTray } = require('./linux')
const update = require('./update')
const engine = require('./shell')
const shortcuts = require('./shortcuts')
const { Badge } = require('./badge')
const { attachEdge } = require('./edge')
const { Language } = require('./language')
const { t } = require('../core/lang')

// Рисунок из build: в Windows это .ico со всеми размерами сразу, в Linux — .png
const picture = (name) => path.join(__dirname, '..', 'build', name + (process.platform === 'win32' ? '.ico' : '.png'))

// Установщик Windows (Squirrel) при установке, обновлении и удалении запускает приложение с особым
// флагом и ждёт, что оно быстро завершится. Окно в это время не открывается. Ярлыки в меню «Пуск»
// и на рабочем столе ставит и убирает Update.exe, который установщик кладёт рядом с папкой приложения.
// Обычный запуск возвращает false
//
// Имя пакета установщика: по нему названы папка программы в %LOCALAPPDATA% и запись в списке
// установленных программ. То же имя стоит в forge.config.js
const PACKAGE_ID = pkg.name.replace(/-/g, '_')

// Значок в списке установленных программ. Установщик умеет ставить его только одним способом:
// скачать из сети по адресу, записанному при сборке. Мессенджер при установке в сеть не ходит,
// поэтому значок кладёт само приложение: файл app.ico рядом с Update.exe (увидев его, установщик
// ничего не скачивает) и путь к нему в записи о программе
function programIcon(root, install) {
  const icon = path.join(root, 'app.ico')
  if (!install) {
    shortcuts.remove(root)
    return fs.rmSync(icon, { force: true })
  }
  fs.copyFileSync(path.join(__dirname, '..', 'build', 'icon.ico'), icon)
  displayIcon(icon)
}

// Номер, под которым Electron записывает Kot в реестр, чтобы работали кнопки уведомлений. Не менять: он один на все версии
const TOAST_CLSID = '{7C1B7E0A-3E5D-4F0C-9B57-2A6D4C90E21B}'

// Удаление программы: эту запись сам Electron не убирает
function removeToastActivator() {
  const reg = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'reg.exe')
  spawnSync(reg, ['delete', ['HKCU', 'Software', 'Classes', 'CLSID', TOAST_CLSID].join(path.sep), '/f'], { stdio: 'ignore', windowsHide: true })
}

function displayIcon(icon) {
  const reg = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'reg.exe')
  const key = ['HKCU', 'Software', 'Microsoft', 'Windows', 'CurrentVersion', 'Uninstall', PACKAGE_ID].join(path.sep)
  spawnSync(reg, ['add', key, '/v', 'DisplayIcon', '/t', 'REG_SZ', '/d', icon, '/f'], { stdio: 'ignore', windowsHide: true })
}

// Значок ярлыков, кнопки на панели задач и записи в списке программ — из этой версии, а не из Kot.exe,
// который поставил установщик: обновление по сети его не меняет (подробно в electron/shortcuts.js).
// Только у установленного Kot: у распакованного архива рядом нет Update.exe
function refreshShortcuts() {
  if (process.platform !== 'win32' || !app.isPackaged || args.hidden) return
  const root = path.resolve(path.dirname(process.execPath), '..')
  if (!fs.existsSync(path.join(root, 'Update.exe'))) return
  try {
    // authors — тот же, что в forge.config.js: по нему установщик называет папку в «Пуске»
    const links = shortcuts.places({ appData: app.getPath('appData'), desktop: app.getPath('desktop'), name: pkg.productName, authors: 'Kot' })
    const source = path.join(__dirname, '..', 'build', 'icon.ico')
    const result = shortcuts.refresh({ root, exe: path.basename(process.execPath), source, links })
    if (result.fresh) displayIcon(result.icon)
    if (result.changed.length > 0) log('значок поставлен ярлыкам: ' + result.changed.length)
  } catch (err) {
    log('значок ярлыкам не поставлен: ' + err.message)
  }
}

function squirrelRun() {
  if (process.platform !== 'win32' || !app.isPackaged) return false
  const flag = process.argv[1]
  if (!['--squirrel-install', '--squirrel-updated', '--squirrel-uninstall', '--squirrel-obsolete'].includes(flag)) return false
  if (flag === '--squirrel-obsolete') {
    app.quit()
    return true
  }
  const root = path.resolve(path.dirname(process.execPath), '..')
  const update = path.join(root, 'Update.exe')
  const action = flag === '--squirrel-uninstall' ? '--removeShortcut' : '--createShortcut'
  try {
    programIcon(root, flag !== '--squirrel-uninstall')
    if (flag === '--squirrel-uninstall') removeToastActivator()
  } catch {}
  try {
    const child = spawn(update, [action, path.basename(process.execPath)], { detached: true, stdio: 'ignore' })
    child.on('error', () => app.quit())
    child.on('close', () => app.quit())
  } catch {
    app.quit()
  }
  return true
}

const installerRun = squirrelRun()

// --name <имя>        отдельная папка данных, чтобы запустить несколько экземпляров
// --bootstrap <узлы>  свои узлы DHT «хост:порт,хост:порт» вместо общей сети (для самопроверки)
// --hidden            окно не показывать (для самопроверки); трея нет, крестик закрывает приложение
// --tray              значок в трее и при --hidden: самопроверка так проверяет крестик и непрочитанное.
//                     Окно при этом остаётся скрытым, подсказка Windows не всплывает
// --selftest          принимать команды самопроверки от запустившего процесса
// --weak              с --selftest: как будто связки ключей в системе нет (бывает в Linux)
// --late-ms <мс>      на сколько сообщение должно быть старше соседних, чтобы считаться опоздавшим
//                     (по умолчанию минута; самопроверка ставит меньше, чтобы не ждать)
// --silent-ms <мс>    через сколько молчания своё устройство считается заброшенным
//                     (по умолчанию 14 дней; самопроверка ставит секунды)
// --lead-ms <мс>      сколько не должно быть видно ведущего группы, чтобы её мог вести помощник
//                     (по умолчанию 30 дней; самопроверка ставит секунды)
// --language <язык>    считать языком системы этот: ru или en. Самопроверка без него работает по-русски
function readArgs(argv) {
  const args = { name: 'a', bootstrap: '', hidden: false, tray: false, selftest: false, weak: false, lateMs: '', silentMs: '', leadMs: '', language: '' }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--name') args.name = String(argv[++i] || '')
    else if (argv[i] === '--bootstrap') args.bootstrap = String(argv[++i] || '')
    else if (argv[i] === '--late-ms') args.lateMs = String(argv[++i] || '')
    else if (argv[i] === '--silent-ms') args.silentMs = String(argv[++i] || '')
    else if (argv[i] === '--lead-ms') args.leadMs = String(argv[++i] || '')
    else if (argv[i] === '--language') args.language = String(argv[++i] || '')
    else if (argv[i] === '--hidden') args.hidden = true
    else if (argv[i] === '--tray') args.tray = true
    else if (argv[i] === '--selftest') args.selftest = true
    else if (argv[i] === '--weak') args.weak = true
  }
  if (!/^[a-z0-9_-]{1,32}$/i.test(args.name)) {
    console.error('Имя экземпляра: латинские буквы, цифры, «-» и «_», не длиннее 32 знаков')
    process.exit(2)
  }
  return args
}

const args = readArgs(process.argv.slice(app.isPackaged ? 1 : 2))

// В самопроверке вместо микрофона — тестовый сигнал Chromium (короткий писк раз в секунду), вместо камеры —
// нарисованная им картинка, а в колонки не выводится ничего. В собранном приложении этого нет
if (args.selftest && !app.isPackaged) {
  // Подставных микрофонов три: тот, что «в Windows», и два на выбор. Камер тоже три
  app.commandLine.appendSwitch('use-fake-device-for-media-stream', 'device-count=3')
  app.commandLine.appendSwitch('mute-audio')
}

// В разработке данные лежат в папке проекта, а не в AppData: так их видно и легко удалить.
// У установленного приложения — в профиле пользователя, в той его части, которая не переезжает
// на другие компьютеры (в Windows это %LOCALAPPDATA%, в Linux ~/.local/share): ключ устройства привязан к этому компьютеру,
// и два компьютера с одним ключом писали бы в базы от имени одного устройства.
// Это не папка программы (%LOCALAPPDATA%\kot): ту установщик при удалении приложения очищает,
// а личность и переписка должны пережить удаление и повторную установку
const DATA_FOLDER = 'kot-data'
const dataDir = app.isPackaged
  ? path.join(linux ? dataHome() : process.env.LOCALAPPDATA || app.getPath('appData'), DATA_FOLDER, args.name)
  : path.join(__dirname, '..', '.data', 'app-' + args.name)
// При служебном запуске установщика папок не создаём: приложение сразу завершится. Права нужны в Linux: там чужую
// папку, если её не закрыть, видят и другие пользователи компьютера
if (!installerRun) fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 })
app.setPath('userData', path.join(dataDir, 'electron'))
// По этому имени Windows связывает окно с ярлыком, который поставил установщик
if (app.isPackaged && process.platform === 'win32') app.setAppUserModelId('com.squirrel.' + PACKAGE_ID + '.' + pkg.productName)
// По этому номеру Windows находит Kot, когда в уведомлении нажали кнопку. Без него номер был бы новым при каждом запуске.
// Только у собранного приложения: запуск из папки проекта записал бы под этим номером путь к своему electron.exe
if (app.isPackaged && process.platform === 'win32' && !installerRun) app.setToastActivatorCLSID(TOAST_CLSID)

// По этому имени рабочий стол Linux связывает окно и уведомления со значком в меню программ: его ставит пакет .deb
if (linux) app.setDesktopName('kot.desktop')

const WORKER = path.join(__dirname, '..', 'worker', 'main.js')
const SHUTDOWN_TIMEOUT = 8000

function log(line) {
  console.log('[msgr:' + args.name + '] ' + line)
}

// Имя, которым устройство назовёт себя в списке «Мои устройства». Потом его можно сменить в окне
const deviceName = (args.name === 'a' ? os.hostname() : os.hostname() + ' (' + args.name + ')').slice(0, 64)

let win = null
// Язык окна, уведомлений и ошибок (electron/language.js). Страница узнаёт его при загрузке, поэтому загружается заново
const language = new Language({
  file: path.join(dataDir, 'language.json'),
  system: () => args.language || (args.selftest ? 'ru' : app.getPreferredSystemLanguages()[0]),
  used: () => fs.existsSync(path.join(dataDir, 'identity.secret')),
  busy: () => calling(),
  onchange(now) {
    call('language', { language: now }).catch((err) => log('ядро не сменило язык: ' + err.message))
    showUnread()
    trayMenu()
    // Сначала уйдёт ответ окну
    setImmediate(() => loadPage().catch((err) => log('страница не загрузилась: ' + err.message)))
  }
})
// Файлы сообщений и диск (electron/files.js). В самопроверке файлы не открываются другими программами и не показываются
// в папке: окно записывает их в свою папку, а что открыли бы и что показали бы, запоминается
const testFiles = args.selftest && !app.isPackaged
const filesSeen = { opened: [], shown: [], copied: [] }
const files = new Files({
  call: (method, params) => call(method, params),
  downloads: () => (testFiles ? path.join(dataDir, 'test-downloads') : app.getPath('downloads')),
  open: async (where) => {
    if (!testFiles) return shell.openPath(where)
    filesSeen.opened.push(where)
    return ''
  },
  show: (where) => {
    if (testFiles) filesSeen.shown.push(where)
    else shell.showItemInFolder(where)
  },
  ask: async (name) => {
    if (testFiles) return path.join(dataDir, 'test-downloads', 'saved', name)
    const parent = win && !win.isDestroyed() ? win : undefined
    const { canceled, filePath } = await dialog.showSaveDialog(parent, { defaultPath: path.join(app.getPath('downloads'), name) })
    return canceled || !filePath ? null : filePath
  },
  copy: async (png) => {
    if (testFiles) filesSeen.copied.push({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) })
    else await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })])
  }
})
// Ссылки в сообщениях: превью страницы (electron/previews.js) и открытие в браузере. Самопроверка браузера не открывает,
// только запоминает адреса, а страницы загружает с этого же компьютера
const linksOpened = []
const previews = new Previews({ web: new Web({ request: (options) => net.request(options), session: () => session.fromPartition('kot-previews'), local: testFiles }), log })
// Показ экрана в звонке: что можно показать и что человек выбрал. В самопроверке вместо экрана — подставные окна
const screenShare = new ScreenShare({ test: args.selftest && !app.isPackaged, own: () => (win && !win.isDestroyed() ? win.getMediaSourceId() : null) })
let worker = null
let nextId = 1
const pending = new Map()
let quitting = false
let stopping = false // фоновый процесс останавливаем сами, приложение работает дальше
let profile = null
// Что ядро знает о новой версии приложения (core/updates.js, state)
const NO_NEWS = { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 }
let news = NO_NEWS

const lock = new Lock({
  file: path.join(dataDir, 'identity.secret'),
  store: secretfile,
  call,
  idle: () => (testIdle === null ? powerMonitor.getSystemIdleTime() : testIdle),
  busy: () => calling(),
  onidle: () => gate.turn(() => gate.lockNow()),
  // Самопроверка умеет притвориться, что связки ключей в системе нет
  strong: async () => !(args.selftest && args.weak) && secretfile.strong()
})
let testIdle = null // самопроверка подставляет свой счётчик: сколько секунд никого нет
let testBefore = null // и код, который страница выполняет раньше своего

// Пароли чата «Сохранённые»: открываются код-паролем на 5 минут. В самопроверке буфер обмена подставной:
// настоящий она не трогает
const testClip = { text: '', readText: async () => testClip.text, write: async (text) => void (testClip.text = text), clear: () => void (testClip.text = '') }
const secrets = new Secrets({
  lock,
  call,
  clipboard: testFiles ? testClip : privateClipboard({ clipboard, ClipboardItem }),
  onchange: (state) => toWindow({ event: 'secrets', data: state })
})

// Личность и замок: первый запуск, блокировка, стирание и что из-за них доступно окну (electron/session.js)
const gate = new Session({
  dir: dataDir,
  store: secretfile,
  lock,
  secrets,
  call,
  log,
  boot: bootWith,
  busy: () => calling(),
  async stop() {
    stopping = true
    try {
      await stopWorker()
    } finally {
      stopping = false
    }
  },
  restart: startWorker,
  // Страница загружается заново: вместе с прежней пропадает всё, что она показывала и помнила
  onlock() {
    toasts.cover()
    notices.clear()
    previews.clear()
    trayFresh()
    return loadPage()
  },
  onunlock() {
    notices.seen()
    trayFresh()
  },
  onerase() {
    toasts.clear()
    notices.reset()
    previews.clear()
    profile = null
    coreAlive = false
    callStage = null
    news = NO_NEWS
    // От стёртой личности на значке не должно остаться ни числа, ни режима
    stateBefore = 'online'
    setUnread(0, false)
  }
})

// Уведомления системы о напоминаниях. Самопроверка их на экран не выводит: запоминает, что показала бы
const testToasts = []
const toasts = new Toasts({
  create: (options) => {
    if (!testFiles) return new Notification({ icon: picture('icon'), ...options })
    const toast = { options, open: false, on: (name, fn) => void (toast[name] = fn), show: () => void (toast.open = true), close: () => void (toast.open = false) }
    testToasts.push(toast)
    return toast
  },
  call,
  locked: () => lock.locked,
  open: (reminder) => {
    showWindow()
    if (reminder !== null) toWindow({ event: 'remind', data: reminder })
  },
  onerror: (err) => log('уведомление: ' + err.message)
})

// Уведомления о сообщениях: что и когда показать, решает core/notices.js, показывает electron/notices.js.
// Самопроверка и их на экран не выводит
const testBanners = []
const banners = new Banners({
  file: path.join(dataDir, 'notices.json'),
  create: (options) => {
    if (!testFiles) return new Notification({ icon: picture('icon'), ...options })
    const banner = { options, open: false, on: (name, fn) => void (banner[name] = fn), show: () => void (banner.open = true), close: () => void (banner.open = false) }
    testBanners.push(banner)
    return banner
  },
  open: (chat) => {
    showWindow()
    if (chat !== '' && !lock.locked) toWindow({ event: 'open', data: { chat } })
  }
})
const notices = new Notices({
  list: () => call('chats.list'),
  guests: async () => (await call('guests')).guests,
  ask: (what, params) => banners.ask(what, params),
  // Пока в окно Kot смотрят, новое видно и так
  hidden: () => !win || win.isDestroyed() || !win.isVisible() || win.isMinimized() || !win.isFocused(),
  locked: () => gate.covered,
  quiet: async () => !banners.on || (await call('profile')).state === 'dnd',
  onerror: (err) => {
    if (!quitting && !stopping) log('уведомления: ' + err.message)
  }
})

const send = (message) => {
  if (win && !win.isDestroyed()) win.webContents.send('event', message)
}
// Закрытому окну из событий ядра достаётся только одно: ядро остановилось
const toWindow = (message) => {
  if (!lock.locked || message.event === 'fatal') send(message)
}

// ------------------------------------------------------------------ фоновый процесс

// Ядро работает в отдельном процессе того же Kot.exe (utilityProcess), а не в отдельной программе:
// брандмауэр Windows спрашивает про каждую программу, и так вопрос один, с именем Kot. Подробно — docs/decisions.md
function startWorker() {
  const child = utilityProcess.fork(WORKER, [gate.coreDir, args.bootstrap, args.lateMs, language.now], { serviceName: 'Kot core', stdio: 'pipe' })
  worker = child
  // Вывод фонового процесса идёт в общий журнал
  child.stdout.on('data', (data) => process.stdout.write(data))
  child.stderr.on('data', (data) => process.stderr.write(data))

  child.on('message', (data) => {
    let message = null
    try {
      message = JSON.parse(String(data))
    } catch {
      return
    }
    if (message.event) {
      if (message.event === 'warning') log('предупреждение ядра: ' + message.data.text)
      if (message.event === 'call') onCall(message.data)
      if (message.event === 'reminders') toasts.update(message.data.due)
      if (message.event === 'chats' || message.event === 'guests') notices.soon()
      if (message.event === 'profile') readState().catch(() => {})
      if (message.event === 'update') {
        // Пока качается Electron, событий много: в журнал идёт только смена состояния
        const same = news.state === message.data.state && news.version === message.data.version
        news = message.data
        if (news.version !== null && !same) log('обновление ' + news.version + ': ' + news.state)
      }
      toWindow(message)
      return
    }
    const request = pending.get(message.id)
    if (!request) return
    pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error))
    else request.resolve(message.result)
  })
  // Ошибка, после которой процесс жить не может (например, кончилась память). Следом придёт exit
  child.on('error', (type, location) => log('фоновый процесс упал: ' + type + ' ' + location))

  child.on('exit', (code) => {
    // Прежний процесс, который уже заменили новым (стирание данных): о нём молчим
    if (worker !== child) return
    for (const request of pending.values()) request.reject(new Error(t('Фоновый процесс завершился')))
    pending.clear()
    worker = null
    if (quitting || stopping) return
    log('фоновый процесс завершился сам, код ' + code)
    toWindow({ event: 'fatal', data: { text: t('Фоновый процесс завершился (код {code}). Перезапустите приложение.', { code }) } })
  })
}

// Просит ядро закрыть хранилища и ждёт, пока процесс завершится: иначе последние записи могут не дойти до диска
async function stopWorker() {
  if (worker === null) return
  const old = worker
  const done = new Promise((resolve) => old.once('exit', resolve))
  const timeout = new Promise((resolve) => setTimeout(resolve, SHUTDOWN_TIMEOUT))
  call('shutdown').catch(() => {})
  await Promise.race([done, timeout])
  if (worker !== old) return
  old.kill()
  await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 1000))])
}

// Запрос к ядру
function call(method, params = {}) {
  if (worker === null) return Promise.reject(new Error(t('Фоновый процесс не запущен')))
  const id = nextId++
  const reply = new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
  worker.postMessage(JSON.stringify({ id, method, params }))
  return reply
}

// ------------------------------------------------------------------ звонок

// Ход звонка знают ядро и окно. Главный процесс делает то, что страница сама не может: мигает кнопкой
// на панели задач, когда звонят, и не даёт системе усыпить приложение, пока идёт разговор
let awake = null
let callStage = null
// Идёт ли звонок или вызов
const calling = () => callStage !== null && callStage !== 'ended'
function onCall(call) {
  callStage = call.stage
  const ring = gate.onCall(call)
  if (ring !== undefined) send({ event: 'ring', data: { ring } })
  if (call.stage === 'active' && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension')
  if (call.stage === 'ended' && awake !== null) {
    powerSaveBlocker.stop(awake)
    awake = null
  }
  if (call.stage === 'ended') screenShare.forget()
  trayFresh()
  // Окно спрятано в трей, а звонят: показываем его, не отнимая клавиатуру у того, чем человек занят
  if (call.stage === 'incoming' && win && !win.isDestroyed() && !win.isVisible() && tray !== null && !args.hidden) win.showInactive()
  if (win && !win.isDestroyed() && !args.hidden) win.flashFrame(call.stage === 'incoming' && !win.isFocused())
}

// Странице разрешено то, без чего нет звонка: микрофон, камера и просьба не гасить экран, пока на нём видео.
// Показывать уведомления, узнавать место и остальное — нет: без этих обработчиков Electron разрешает всё.
// Снимать экран Electron спрашивает отдельно, под именем display-capture. Это можно, только пока идёт звонок
// и человек только что выбрал в окне Kot, что показать (electron/screen.js); что именно снимать, решает
// главный процесс, а не страница. Во весь монитор — только окну Kot: так смотрят чужой экран с мелким текстом
const CALL_MEDIA = ['audio', 'video']

function allowCallsOnly() {
  const ours = (contents) => win !== null && !win.isDestroyed() && contents === win.webContents
  session.defaultSession.setPermissionRequestHandler((contents, permission, done, details) => {
    const types = (details && details.mediaTypes) || []
    if (permission === 'display-capture') return done(ours(contents) && calling() && screenShare.pending())
    if (permission === 'fullscreen') return done(ours(contents))
    done(permission === 'screen-wake-lock' || (permission === 'media' && types.length > 0 && types.every((type) => CALL_MEDIA.includes(type))))
  })
  session.defaultSession.setPermissionCheckHandler(
    (contents, permission, origin, details) => permission === 'screen-wake-lock' || (permission === 'media' && CALL_MEDIA.includes(details.mediaType))
  )
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => callback(calling() ? screenShare.take() : null))
}

// Показ экрана. action: sources — что можно показать, choose — человек выбрал. Ответ { ok, result } или { ok: false, error }
async function screenAction(action, payload) {
  if (lock.locked) throw new Error(t('Приложение заблокировано'))
  if (!calling()) throw new Error(t('Показать экран можно только во время звонка'))
  if (action === 'sources') return screenShare.sources()
  if (action === 'choose') return screenShare.choose(String(payload.id || ''))
  throw new Error(t('Неизвестная команда: {action}', { action }))
}
ipcMain.handle('screen', (evt, action, payload) =>
  screenAction(String(action), payload || {}).then(
    (result) => ({ ok: true, result }),
    (err) => ({ ok: false, error: err.message })
  )
)

// ------------------------------------------------------------------ запуск ядра

async function bootWith(secret) {
  const since = Date.now()
  try {
    profile = await call('boot', { secret, deviceName, silentAfter: Number(args.silentMs) || 0, leadAfter: Number(args.leadMs) || 0, update: update.options() })
  } catch (err) {
    giveUp()
    throw err
  }
  // Ядро работает: значит, годна и поставленная версия
  coreAlive = true
  judgeUpdate()
  log('адрес ' + profile.address)
  selftestSend({ event: 'booted', profile })
  noteState(profile.state)
  notices.begin(since)
}

// Запускает фоновый процесс. Если секрет уже есть, сразу запускает и ядро;
// если нет или он под код-паролем, ядро ждёт человека в окне
async function start() {
  if (!(await secretfile.available())) {
    throw new Error(t('Защищённое хранилище системы недоступно: хранить ключ личности негде'))
  }
  if (await lock.check()) log('связки ключей в системе нет: без код-пароля не обойтись')
  gate.recover()
  startWorker()
  await gate.open()
  trayFresh()
}

// ------------------------------------------------------------------ обновление приложения

// Работает ли только что поставленная версия. Для этого должны ожить и страница, и ядро. Личности ещё нет —
// достаточно страницы; ядро ждёт код-пароля — решим, когда его введут
let pageAlive = false
let coreAlive = false
function judgeUpdate() {
  if (!pageAlive) return
  const stage = coreAlive ? 'ready' : gate.stage
  // Новому Electron код-пароль не помеха: окно есть, а ядро в нём уже запускали (worker/shell.js)
  if (stage !== 'starting') engine.confirm()
  if (stage === 'locked') update.pause()
  else if (stage !== 'starting') update.confirm()
}

// Поставленная версия не работает: перезапускаемся, и запускатель вернёт прежнюю. Отвечает, есть ли что возвращать
let leaving = false
function giveUp() {
  if (leaving) return true
  // Сначала под подозрением новый Electron: прежний вернёт страж (electron/guard.js), и с ним код попробует ещё раз
  if (engine.fail()) {
    leaving = true
    log('в новом Electron Kot не запустился, возвращаю прежний')
    app.exit(1)
    return true
  }
  if (!update.fail()) return false
  leaving = true
  log('новая версия не запустилась, возвращаю прежнюю')
  app.relaunch()
  app.quit()
  return true
}

//   state    что известно о новой версии
//   restart  перезапуститься: скачанную версию поставит запускатель, новый Electron — electron/shell.js
//   skip     пропустить готовую версию: она не встанет при запуске, и о ней не напоминают
//   unskip   всё-таки поставить пропущенную
//   check    посмотреть, нет ли новой, прямо сейчас
async function updateAction(action) {
  if (action === 'state') return lock.locked ? NO_NEWS : news
  if (lock.locked || gate.stage !== 'ready') throw new Error(t('Сейчас это действие недоступно'))
  if (action === 'check') {
    await call('update.check')
    return news
  }
  if (action === 'skip' && (news.state === 'ready' || news.state === 'manual' || news.state === 'blocked')) {
    log('пропущена версия ' + news.version)
    await call('update.skip', { version: news.version })
    return news
  }
  if (action === 'unskip' && news.state === 'skipped') {
    log('всё-таки ставим версию ' + news.version)
    await call('update.skip', { version: null })
    return news
  }
  if (action !== 'restart' || news.state !== 'ready') throw new Error(t('Сейчас это действие недоступно'))
  if (calling()) throw new Error(t('Сначала завершите звонок'))
  log('перезапуск ради версии ' + news.version)
  app.relaunch()
  app.quit()
  return null
}
ipcMain.handle('update', (evt, action) => gate.turn(() => updateAction(String(action))))

// ------------------------------------------------------------------ первый запуск, код-пароль и блокировка

// Что значит каждое действие — в electron/session.js
// После каждого меню у значка может стать другим: появилась личность, задали или убрали код
ipcMain.handle('setup', (evt, action, payload) => gate.setup(action, payload).finally(trayFresh))
ipcMain.handle('lock', (evt, action, payload) => gate.lockAction(action, payload).finally(trayFresh))
ipcMain.handle('secret', (evt, action, payload) => gate.secret(action, payload))

// ------------------------------------------------------------------ окно

// Страница спрашивает это первым делом: раз спросила, её код работает
ipcMain.handle('info', () => {
  pageAlive = true
  judgeUpdate()
  return { name: args.name, version: pkg.version }
})

// Язык: страница спрашивает его до своей первой строки и ждёт ответа, иначе надписи мелькнули бы на другом
ipcMain.on('language', (evt) => {
  evt.returnValue = language.state()
})
ipcMain.handle('language', (evt, choice) => {
  try {
    return { ok: true, result: language.choose(String(choice)) }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// Ответ всегда объект { ok, ... }: так текст ошибки доходит до окна без обёрток Electron
ipcMain.handle('rpc', (evt, method, params) =>
  gate.request(method, params, async (name, sent) => {
    if (name !== 'file.send') return call(name, sent)
    const file = files.resolve(sent)
    const result = await call(name, file)
    files.done(file.ticket)
    return result
  })
)

ipcMain.handle('copy', (evt, text) => clipboard.writeText(String(text)))

// Файлы сообщений: action save — «Сохранить как…», open — открыть, show — показать в папке; у картинок — savePicture
// и copyPicture, в буфер обмена. Ответ { ok, result } или { ok: false, error }
ipcMain.handle('files', (evt, action, payload) => gate.withCore(() => files.action(String(action), payload || {})))
// Человек выбрал файл или бросил его на окно: путь узнал preload, окно получит ярлык (electron/files.js)
ipcMain.handle('files-offer', (evt, where) => gate.withCore(() => files.offer(where)))

// Ссылки: open — открыть в браузере, preview — что на странице. Ответ { ok, result } или { ok: false, error }.
// Системе отдаётся только адрес страницы: по чужой ссылке другого вида она запустила бы программу
async function linkAction(action, { url }) {
  if (action === 'preview') return previews.find(String(url))
  if (action !== 'open') throw new Error(t('Неизвестная команда: {action}', { action }))
  const { protocol, href } = new URL(String(url))
  if (protocol !== 'https:' && protocol !== 'http:') throw new Error(t('Это не адрес страницы'))
  if (testFiles) linksOpened.push(href)
  else await shell.openExternal(href)
  return null
}
ipcMain.handle('links', (evt, action, payload) => gate.withCore(() => linkAction(String(action), payload || {})))

// Уведомления о сообщениях: state — включены ли, set — включить или выключить. Ответ такой же
ipcMain.handle('notices', (evt, action, payload) => gate.withCore(async () => banners.action(String(action), payload || {})))

async function createWindow() {
  allowCallsOnly()
  win = new BrowserWindow({
    width: 1040,
    height: 720,
    minWidth: 720,
    minHeight: 480,
    show: !args.hidden,
    title: 'Kot: ' + args.name,
    icon: picture('icon'),
    // Цвет окна до загрузки страницы: под тему системы. Свою тему страница ставит сама
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#17212b' : '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      // Входящий звонок должен быть слышен, даже если в окне ещё ни разу не нажимали
      autoplayPolicy: 'no-user-gesture-required',
      // Скрытое окно самопроверки должно рисоваться, иначе снимок будет пустым
      backgroundThrottling: !args.hidden
    }
  })
  win.setMenuBarVisibility(false)
  if (badge !== null) badge.attach(win)
  attachEdge(win, log)
  // Kot открыли: уведомление без слов, показанное под замком, своё дело сделало
  win.on('focus', () => notices.seen())
  // Крестик прячет окно в трей, если он есть: Kot работает дальше. Закрывается окно, только когда
  // выходит само приложение: «Выйти» в трее, перезапуск ради новой версии, выключение Windows.
  // В Linux трей показывает не всякий рабочий стол. Спрятать окно там, где значка нет, — потерять его, поэтому Kot выходит
  win.on('close', (evt) => {
    if (exiting || tray === null || (linux && !hasTray())) return
    evt.preventDefault()
    win.hide()
    trayHint()
  })
  // Windows выключается или человек выходит из системы: окно не держит её, прячась в трей
  win.on('query-session-end', () => {
    exiting = true
  })
  win.on('session-end', () => {
    exiting = true
  })
  // Подставные окна самопроверки иначе не дали бы приложению закрыться вместе с окном
  win.on('closed', () => screenShare.close())

  // Окно показывает только свою страницу: никаких переходов и новых окон
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (evt) => evt.preventDefault())

  // Ошибки страницы пишем в общий журнал, иначе их не видно
  win.webContents.on('console-message', (evt) => {
    if (evt.level === 'error') {
      log('ошибка в окне: ' + evt.message)
      selftestSend({ event: 'window-error', text: evt.message })
    }
  })
  win.webContents.on('preload-error', (evt, file, err) => log('ошибка preload: ' + err.message))

  await loadPage()
}

// ------------------------------------------------------------------ трей

// Значок манула в трее (в Windows — область уведомлений). Пока он есть, крестик окна не закрывает Kot,
// а прячет: сообщения приходят, звонки звонят. Щелчок по значку возвращает окно, в его меню «Открыть Kot»,
// «Не беспокоить», «Заблокировать» и «Выйти». Есть непрочитанное — у манула кружок с числом, оно же в подсказке.
// Самопроверке (--hidden) трей не нужен, у неё крестик закрывает приложение; --tray его всё же включает.
// Прячет только крестик (и win.close() главного процесса): window.close() из страницы Electron
// выполняет сразу, события close не будет. Этим пользуются проверки собранного приложения: так они его закрывают
let tray = null
// Приложение выходит: окно больше не прячем
let exiting = false
// Есть непрочитанное: на голове манула кружок с числом, от десяти — «9+». Красный, а при «Не беспокоить» серый.
// Значки готовые, в build/tray: unread-3.ico, unread-9plus.ico, quiet-3.ico (рисует npm run icon)
const trayBadge = (count, quiet) => (quiet ? 'quiet-' : 'unread-') + (count > 9 ? '9plus' : String(count))
const trayFile = (image) => picture(image === 'tray' ? 'tray' : path.join('tray', image))
const trayTitle = args.name === 'a' ? 'Kot' : 'Kot: ' + args.name
let unread = 0
let unreadQuiet = false
// Что сейчас у значка: tray, unread-3, quiet-9plus…, и подсказка. Самопроверка читает это командой tray
const trayState = { image: 'tray', tooltip: trayTitle }
// Подсказку «Kot работает в трее» показываем один раз на устройстве: отметка лежит в папке данных
const trayHintFile = path.join(dataDir, 'tray-hint.shown')
// То же число на кнопке Kot в панели задач: так умеет только Windows
const badge = process.platform === 'win32' ? new Badge() : null

function createTray() {
  if (args.hidden && !args.tray) return
  // Непрочитанное могло прийти раньше, чем появился значок: он сразу с кружком
  tray = new Tray(trayFile(trayState.image))
  tray.setToolTip(trayState.tooltip)
  trayMenu()
  tray.on('click', showWindow)
}

// Меню значка два. Полное — пока Kot открыт. Короткое — пока он заперт или личности ещё нет: состояние видят
// собеседники, и менять его должен тот, кто знает код. Оба держим, а не собираем на каждую перемену: меню могли
// раскрыть как раз сейчас. Меняются в нём только отметка и то, можно ли заблокировать (trayFresh)
let trayMenus = null
function trayMenu() {
  if (tray === null) return
  const first = () => [{ label: t('Открыть Kot'), click: showWindow }, { type: 'separator' }]
  const last = () => ({ label: t('Выйти'), click: () => app.quit() })
  trayMenus = {
    full: Menu.buildFromTemplate([
      ...first(),
      // То же состояние, что в меню окна под именем: одно на все свои устройства. Поэтому «Состояние», а не «Без звука»
      { id: 'quiet', type: 'checkbox', label: t('Состояние «Не беспокоить»'), click: switchQuiet },
      { id: 'lock', label: t('Заблокировать'), click: () => gate.turn(() => gate.lockNow()) },
      { type: 'separator' },
      last()
    ]),
    short: Menu.buildFromTemplate([...first(), last()])
  }
  trayFresh()
}

// Какое меню у значка сейчас и что в нём отмечено. Звонок не заблокировать, а без код-пароля и нечем.
// В Linux рабочий стол держит копию меню: перемены он увидит, только если отдать его заново
function trayFresh() {
  if (trayMenus === null) return
  const { full, short } = trayMenus
  full.getMenuItemById('quiet').checked = unreadQuiet
  full.getMenuItemById('lock').visible = lock.enabled
  full.getMenuItemById('lock').enabled = !calling()
  trayMenus.now = gate.stage === 'ready' && !lock.locked ? full : short
  tray.setContextMenu(trayMenus.now)
}

// Меню словами, для самопроверки: «✓» — отмечен, «×» — нажать нельзя
const trayText = () =>
  (trayMenus === null ? [] : trayMenus.now.items).filter((item) => item.visible).map((item) => (item.type === 'separator' ? '—' : (item.checked ? '✓ ' : '') + item.label + (item.enabled ? '' : ' ×')))

// Состояние узнаём у ядра, а не у окна: меняют его и здесь, и на другом своём устройстве, и пока Kot заперт.
// Последнее, кроме «Не беспокоить», помним: к нему возвращает снятая в трее отметка
let stateBefore = 'online'
function noteState(state) {
  if (state !== 'dnd') stateBefore = state
  setUnread(unread, state === 'dnd')
}
const readState = async () => noteState((await call('profile')).state)

// «Не беспокоить» из трея. Идёт через те же ворота, что и просьбы окна: Kot мог закрыться кодом, пока меню раскрыто
async function switchQuiet() {
  const { ok, error } = await gate.withCore(async () => {
    const { state } = await call('profile')
    await call('profile.update', { state: state === 'dnd' ? stateBefore : 'dnd' })
    await readState()
  })
  if (!ok) log('состояние из трея не сменилось: ' + error)
  // Щелчок уже поставил или снял отметку сам: ставим ту, что верна
  trayFresh()
}

function showWindow() {
  // Скрытое окно самопроверки на экран не выводим
  if (!win || win.isDestroyed() || args.hidden) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

// Сколько непрочитанных сообщений во всех чатах (присылает окно) и стоит ли «Не беспокоить» (сообщает ядро)
function setUnread(count, quiet) {
  const next = Number.isInteger(count) && count > 0 ? count : 0
  if (next === unread && quiet === unreadQuiet) return
  unread = next
  unreadQuiet = quiet
  showUnread()
  trayFresh()
}

// Что должно быть на значке, помним и без него: значок, созданный позже, возьмёт это отсюда
function showUnread() {
  const image = unread > 0 ? trayBadge(unread, unreadQuiet) : 'tray'
  const changed = image !== trayState.image
  trayState.image = image
  // «Не беспокоить» видно и без непрочитанного: забытый режим объясняет, почему Kot молчит
  const title = unreadQuiet ? t('{title} · Не беспокоить', { title: trayTitle }) : trayTitle
  trayState.tooltip = unread > 0 ? t('{title} — непрочитанных: {count}', { title, count: unread }) : title
  if (badge !== null) badge.set(unread > 0 ? image : null, unread)
  if (tray === null) return
  if (changed) tray.setImage(trayFile(image))
  tray.setToolTip(trayState.tooltip)
}
ipcMain.on('unread', (evt, count) => {
  if (win && !win.isDestroyed() && evt.sender === win.webContents) setUnread(count, unreadQuiet)
})

function trayHint() {
  if (tray === null || args.hidden || fs.existsSync(trayHintFile)) return
  try {
    fs.writeFileSync(trayHintFile, new Date().toISOString())
  } catch {
    // Отметку не записали: подсказка покажется ещё раз, это не беда
  }
  const title = t('Kot работает в трее')
  const content = t('Сообщения и звонки приходят. Открыть — щелчок по манулу, выйти — правой кнопкой, «Выйти».')
  if (linux) new Notification({ icon: picture('icon'), title, body: content }).show()
  else tray.displayBalloon({ iconType: 'none', icon: picture('icon'), title, content })
}

async function loadPage() {
  if (!win || win.isDestroyed()) return
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'dist', 'index.html'))
  // Скрытое окно кадров само не рисует, и анимация в нём застывает на первом кадре: меню на снимке
  // было бы прозрачным. Поэтому в скрытом окне анимации выключены, снимок показывает готовый вид
  if (args.hidden) {
    await win.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }')
  }
}

// ------------------------------------------------------------------ самопроверка

// С флагом --selftest запустивший процесс (scripts/selftest.js) управляет окном:
// выполняет в нём код, снимает его и закрывает приложение. Команда window — для опыта с настоящим окном
// (.data/probe/window.js). В собранном приложении этого нет.
function selftestSend(message) {
  if (args.selftest && process.send) process.send(message)
}

// Сколько разных цветов на снимке (смотрим каждую 53-ю точку). У пустого окна цвет один
function countColors(image) {
  const bitmap = image.getBitmap()
  const colors = new Set()
  for (let i = 0; i + 3 < bitmap.length && colors.size < 256; i += 4 * 53) {
    colors.add((bitmap[i] << 16) | (bitmap[i + 1] << 8) | bitmap[i + 2])
  }
  return colors.size
}

function listenSelftest() {
  if (!args.selftest || app.isPackaged || !process.send) return
  process.on('message', async (message) => {
    const reply = (data) => process.send({ id: message.id, ...data })
    try {
      if (message.cmd === 'eval') {
        reply({ ok: true, value: await win.webContents.executeJavaScript(message.code, true) })
      } else if (message.cmd === 'shot') {
        const image = await win.webContents.capturePage(undefined, { stayHidden: true })
        fs.writeFileSync(message.file, image.toPNG())
        reply({ ok: true, value: { ...image.getSize(), colors: countColors(image) } })
      } else if (message.cmd === 'window') {
        // Для опыта с настоящим окном: выбрать его, снять выбор, свернуть, вернуть — и что о нём знает система
        if (message.action === 'focus') win.focus()
        else if (message.action === 'blur') win.blur()
        else if (message.action === 'minimize') win.minimize()
        else if (message.action === 'restore') win.restore()
        // Как крестиком: главный процесс просит окно закрыться, событие close приходит
        else if (message.action === 'close') win.close()
        reply({ ok: true, value: { focused: win.isFocused(), visible: win.isVisible(), minimized: win.isMinimized() } })
      } else if (message.cmd === 'idle') {
        // Как будто за компьютером столько секунд никого нет: проверка не ждёт минутами.
        // slept — столько секунд назад приложение проверяло это в последний раз: компьютер спал.
        // Без seconds — человек вернулся, и прошёл очередной такт
        testIdle = message.seconds || 0
        if (message.seconds !== undefined) lock.activeAt = Date.now() - (message.slept || message.seconds) * 1000
        lock.tick()
        await gate.queue
        reply({ ok: true, value: lock.locked })
      } else if (message.cmd === 'tray') {
        // Значок в трее и окно: есть ли значок, что на нём и есть ли такой файл, спрятано ли окно.
        // message.image — спросить про файл другого значка (unread-9plus и т. п.): лежат ли все в сборке.
        // message.press — нажать пункт меню: quiet или lock; menu в ответе — что в меню сейчас
        if (typeof message.press === 'string') trayMenus.full.getMenuItemById(message.press).click()
        const alive = win !== null && !win.isDestroyed()
        const exists = fs.existsSync(trayFile(typeof message.image === 'string' ? message.image : trayState.image))
        // taskbar — кружок на кнопке в панели задач: какой он и сколько в его картинке точек
        const shown = badge === null || badge.name === null ? null : badge.image(badge.name)
        const taskbar = shown === null ? null : { image: badge.name, size: shown.getSize().width, empty: shown.isEmpty() }
        reply({ ok: true, value: { tray: tray !== null, taskbar, ...trayState, unread, quiet: unreadQuiet, menu: trayText(), exists, visible: alive && win.isVisible(), destroyed: !alive } })
      } else if (message.cmd === 'toasts') {
        // Напоминания: какие уведомления сейчас показаны. click и action — нажать на уведомление или на его кнопку
        const shown = testToasts.filter((toast) => toast.open)
        if (message.action === 'click') shown[message.index].click()
        else if (message.action === 'button') shown[message.index].action({ actionIndex: message.button })
        reply({ ok: true, value: shown.map(({ options }) => ({ title: options.title, body: options.body, buttons: (options.actions || []).map(({ text }) => text) })) })
      } else if (message.cmd === 'banners') {
        // Уведомления о сообщениях: какие сейчас показаны. click — нажать на уведомление
        const shown = testBanners.filter((banner) => banner.open)
        if (message.action === 'click') shown[message.index].click()
        reply({ ok: true, value: shown.map(({ options }) => ({ title: options.title, body: options.body, silent: options.silent })) })
      } else if (message.cmd === 'secrets') {
        // Пароли: что в буфере обмена; expire — прошло 5 минут; wipe — прошло 30 секунд после копирования
        if (message.action === 'expire') secrets.close()
        else if (message.action === 'wipe') await secrets.wipe()
        reply({ ok: true, value: { ...secrets.state(), clipboard: testClip.text } })
      } else if (message.cmd === 'files') {
        // Файлы: выдать ярлык на файл с диска, как если бы его выбрали; что открыли бы и показали бы в Проводнике
        if (message.action === 'offer') reply({ ok: true, value: await files.offer(message.path) })
        else reply({ ok: true, value: { ...filesSeen, downloads: path.join(dataDir, 'test-downloads') } })
      } else if (message.cmd === 'links') {
        // Какие ссылки открылись бы в браузере
        reply({ ok: true, value: linksOpened })
      } else if (message.cmd === 'pick') {
        // Выбрать файлы в поле выбора файла окна, как это сделал бы человек: у файлов будет настоящий путь
        const dbg = win.webContents.debugger
        if (!dbg.isAttached()) dbg.attach('1.3')
        const { root } = await dbg.sendCommand('DOM.getDocument', { depth: 0 })
        const { nodeId } = await dbg.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: message.selector })
        if (!nodeId) throw new Error(t('Нет поля {selector}', { selector: message.selector }))
        await dbg.sendCommand('DOM.setFileInputFiles', { nodeId, files: message.files })
        reply({ ok: true })
      } else if (message.cmd === 'drag') {
        // Тащить над окном файлы с диска, как из Проводника: type — dragEnter, dragOver, drop или dragCancel
        const dbg = win.webContents.debugger
        if (!dbg.isAttached()) dbg.attach('1.3')
        await dbg.sendCommand('Input.dispatchDragEvent', { type: message.type, x: message.x, y: message.y, data: { items: [], files: message.files, dragOperationsMask: 1 } })
        reply({ ok: true })
      } else if (message.cmd === 'before') {
        // Код, который страница выполнит раньше своего, и страница заново. Так ей переставляют часы (scripts/clock.js)
        const dbg = win.webContents.debugger
        if (!dbg.isAttached()) dbg.attach('1.3')
        await dbg.sendCommand('Page.enable')
        if (testBefore !== null) await dbg.sendCommand('Page.removeScriptToEvaluateOnNewDocument', { identifier: testBefore })
        testBefore = (await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: message.code })).identifier
        await loadPage()
        reply({ ok: true })
      } else if (message.cmd === 'quit') {
        reply({ ok: true })
        app.quit()
      } else {
        reply({ ok: false, error: 'Неизвестная команда самопроверки' })
      }
    } catch (err) {
      reply({ ok: false, error: err.message })
    }
  })
}

// ------------------------------------------------------------------ запуск и выход

// Один экземпляр на одну папку данных. Второй с другим --name запускается без помех
if (installerRun) {
  // Служебный запуск установщика: ярлыки поставлены или убраны, приложение завершается само
} else if (!app.requestSingleInstanceLock()) {
  console.error('Экземпляр «' + args.name + '» уже запущен. Второй запускается с другим именем: npm start -- --name b')
  app.exit(1)
} else {
  // Kot запустили ещё раз, например ярлыком, пока он спрятан в трей: показываем окно
  app.on('second-instance', showWindow)

  app.whenReady().then(async () => {
    listenSelftest()
    language.start()
    gate.started = start()
    try {
      await gate.started
      await createWindow()
      createTray()
      setImmediate(refreshShortcuts)
      // profile есть, только если личность на этом устройстве уже была
      selftestSend({ event: 'ready', stage: gate.stage, profile })
    } catch (err) {
      log('запуск не удался: ' + err.message)
      selftestSend({ event: 'failed', text: err.message })
      // Связку ключей не открыли: новая версия тут ни при чём
      if (err.keyring !== true && giveUp()) return
      if (!args.hidden) dialog.showErrorBox(t('Kot не запустился'), err.message)
      app.quit()
    }
  })

  app.on('window-all-closed', () => app.quit())

  // Перед выходом даём ядру закрыть хранилища: иначе последние записи могут не дойти до диска
  app.on('before-quit', (evt) => {
    exiting = true
    if (quitting || worker === null) return
    quitting = true
    evt.preventDefault()
    toasts.clear()
    banners.clear()
    // Скопированный пароль не переживает Kot
    secrets
      .wipe()
      .catch(() => {})
      .then(stopWorker)
      .then(() => app.quit())
  })
}
