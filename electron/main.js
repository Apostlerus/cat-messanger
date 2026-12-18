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
const { app, BrowserWindow, ClipboardItem, Menu, Notification, Tray, ipcMain, clipboard, dialog, nativeTheme, session, powerMonitor, powerSaveBlocker, shell, utilityProcess } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawn, spawnSync } = require('child_process')
const pkg = require('../package.json')
const secretfile = require('./secretfile')
const { Lock } = require('./lock')
const { ScreenShare } = require('./screen')
const { Files } = require('./files')
const { Secrets, privateClipboard } = require('./secrets')
const { Toasts } = require('./toasts')
const { linux, dataHome, hasTray } = require('./linux')
const update = require('./update')
const engine = require('./shell')
const shortcuts = require('./shortcuts')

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
function readArgs(argv) {
  const args = { name: 'a', bootstrap: '', hidden: false, tray: false, selftest: false, weak: false, lateMs: '', silentMs: '', leadMs: '' }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--name') args.name = String(argv[++i] || '')
    else if (argv[i] === '--bootstrap') args.bootstrap = String(argv[++i] || '')
    else if (argv[i] === '--late-ms') args.lateMs = String(argv[++i] || '')
    else if (argv[i] === '--silent-ms') args.silentMs = String(argv[++i] || '')
    else if (argv[i] === '--lead-ms') args.leadMs = String(argv[++i] || '')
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

const secretFile = path.join(dataDir, 'identity.secret')
// Заготовка подключаемого устройства: его ключ есть, ответа от первого устройства ещё нет
const pendingFile = path.join(dataDir, 'identity.pending')
// Секрет, который стирают вместе с данными. Пока файл есть, стирание не закончено
const erasedFile = path.join(dataDir, 'identity.erased')
const coreDir = path.join(dataDir, 'core')
const WORKER = path.join(__dirname, '..', 'worker', 'main.js')
const SHUTDOWN_TIMEOUT = 8000

// Команды, которые окно может передать ядру. Служебные (boot, secret.*, pair.*, shutdown) сюда не входят
const WINDOW_METHODS = new Set([
  'profile',
  'profile.rename',
  'profile.update',
  'profile.avatar',
  'profile.avatarClear',
  'avatar.read',
  'contacts.rename',
  'peers',
  'chats.list',
  'chats.pin',
  'tabs.list',
  'tabs.save',
  'tabs.remove',
  'tabs.arrange',
  'chats.create',
  'chats.join',
  'chats.invite',
  'chats.rekey',
  'groups.create',
  'groups.invite',
  'groups.uninvite',
  'groups.answer',
  'groups.remove',
  'groups.hand',
  'groups.help',
  'groups.takeover',
  'groups.rename',
  'groups.leave',
  'groups.stay',
  'groups.erase',
  'groups.reach',
  // Чат «Сохранённые» (с 0.21.0). Пароль окну отдаёт не ядро, а electron/secrets.js, поэтому saved.reveal здесь нет
  'saved.open',
  'saved.keep',
  'saved.add',
  'saved.edit',
  'saved.tick',
  'saved.done',
  'saved.snooze',
  'saved.reminders',
  'feed.read',
  'feed.seen',
  'feed.readers',
  'feed.locate',
  'search.messages',
  'search.chat',
  'msg.send',
  'msg.edit',
  'msg.remove',
  'msg.react',
  'picture.send',
  'picture.read',
  // Файлы и голосовые (с 0.17.0). file.send приходит с ярлыком файла, путь подставляет главный процесс (electron/files.js)
  'file.send',
  'file.sendBytes',
  'file.fetch',
  'file.stop',
  'voice.send',
  'voice.read',
  'call.state',
  'call.start',
  'call.accept',
  'call.end',
  'call.signal',
  'call.gather',
  'call.join',
  'call.going',
  'call.reach',
  'call.room',
  'call.roomReach',
  'devices.list',
  'devices.attest',
  'devices.revoke',
  'devices.rename'
])

function log(line) {
  console.log('[msgr:' + args.name + '] ' + line)
}

// Имя, которым устройство назовёт себя в списке «Мои устройства». Потом его можно сменить в окне
const deviceName = (args.name === 'a' ? os.hostname() : os.hostname() + ' (' + args.name + ')').slice(0, 64)

let win = null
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
// Показ экрана в звонке: что можно показать и что человек выбрал. В самопроверке вместо экрана — подставные окна
const screenShare = new ScreenShare({ test: args.selftest && !app.isPackaged, own: () => (win && !win.isDestroyed() ? win.getMediaSourceId() : null) })
let worker = null
let nextId = 1
const pending = new Map()
let started = null
let quitting = false
let stopping = false // фоновый процесс останавливаем сами, приложение работает дальше
// starting — идёт запуск; choose — личности нет, человек выбирает (а прежде, если связки ключей в системе нет,
// задаёт код-пароль: окно видит это как passcode); pairing — устройство ждёт ответа
// от первого; locked — личность есть, но ядро не запущено: нужен код-пароль; ready — ядро запущено
let stage = 'starting'
let profile = null
// Что ядро знает о новой версии приложения (core/updates.js, state)
const NO_NEWS = { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 }
let news = NO_NEWS

const lock = new Lock({
  file: secretFile,
  call,
  idle: () => (testIdle === null ? powerMonitor.getSystemIdleTime() : testIdle),
  busy: () => calling(),
  onidle: () => inTurn(lockNow),
  // Самопроверка умеет притвориться, что связки ключей в системе нет
  strong: async () => !(args.selftest && args.weak) && secretfile.strong()
})
let testIdle = null // самопроверка подставляет свой счётчик: сколько секунд никого нет

// Пароли чата «Сохранённые»: открываются код-паролем на 5 минут. В самопроверке буфер обмена подставной:
// настоящий она не трогает
const testClip = { text: '', readText: async () => testClip.text, write: async (text) => void (testClip.text = text), clear: () => void (testClip.text = '') }
const secrets = new Secrets({
  lock,
  call,
  clipboard: testFiles ? testClip : privateClipboard({ clipboard, ClipboardItem }),
  onchange: (state) => toWindow({ event: 'secrets', data: state })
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
  const child = utilityProcess.fork(WORKER, [coreDir, args.bootstrap, args.lateMs], { serviceName: 'Kot core', stdio: 'pipe' })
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
    for (const request of pending.values()) request.reject(new Error('Фоновый процесс завершился'))
    pending.clear()
    worker = null
    if (quitting || stopping) return
    log('фоновый процесс завершился сам, код ' + code)
    toWindow({ event: 'fatal', data: { text: 'Фоновый процесс завершился (код ' + code + '). Перезапустите приложение.' } })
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
  if (worker === null) return Promise.reject(new Error('Фоновый процесс не запущен'))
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
// Что показать закрытому окну: ringing — звонят сейчас, missed — звонок пропущен, null — ничего. Кто звонит, оно не знает
let ring = null
// Звонок, пропущенный при закрытом окне: покажем его, когда откроют
let missedCall = null

function onCall(call) {
  callStage = call.stage
  if (lock.locked) {
    if (call.stage === 'ended' && call.reason === 'missed') missedCall = call
    ring = call.stage === 'incoming' ? 'ringing' : missedCall !== null ? 'missed' : null
    send({ event: 'ring', data: { ring } })
  }
  if (call.stage === 'active' && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension')
  if (call.stage === 'ended' && awake !== null) {
    powerSaveBlocker.stop(awake)
    awake = null
  }
  if (call.stage === 'ended') screenShare.forget()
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
  if (lock.locked) throw new Error('Приложение заблокировано')
  if (!calling()) throw new Error('Показать экран можно только во время звонка')
  if (action === 'sources') return screenShare.sources()
  if (action === 'choose') return screenShare.choose(String(payload.id || ''))
  throw new Error('Неизвестная команда: ' + action)
}
ipcMain.handle('screen', (evt, action, payload) =>
  screenAction(String(action), payload || {}).then(
    (result) => ({ ok: true, result }),
    (err) => ({ ok: false, error: err.message })
  )
)

// ------------------------------------------------------------------ запуск ядра

async function bootWith(secret) {
  try {
    profile = await call('boot', { secret, deviceName, silentAfter: Number(args.silentMs) || 0, leadAfter: Number(args.leadMs) || 0, update: update.options() })
  } catch (err) {
    giveUp()
    throw err
  }
  stage = 'ready'
  judgeUpdate()
  log('адрес ' + profile.address)
  selftestSend({ event: 'booted', profile })
}

// Запускает фоновый процесс. Если секрет уже есть, сразу запускает и ядро;
// если нет или он под код-паролем, ядро ждёт человека в окне
async function start() {
  if (!(await secretfile.available())) {
    throw new Error('Защищённое хранилище системы недоступно: хранить ключ личности негде')
  }
  if (await lock.check()) log('связки ключей в системе нет: без код-пароля не обойтись')
  if (fs.existsSync(erasedFile)) finishErase()
  startWorker()
  if (lock.exists()) {
    const secret = await lock.load()
    if (secret === null) stage = 'locked'
    else await bootWith(secret)
  } else {
    // Заготовку подключения запирала связка ключей, а её больше нет: прочесть заготовку нечем, начинают сначала
    if (lock.required) dropPairing()
    stage = fs.existsSync(pendingFile) ? 'pairing' : 'choose'
  }
}

// ------------------------------------------------------------------ обновление приложения

// Работает ли только что поставленная версия. Для этого должны ожить и страница, и ядро. Личности ещё нет —
// достаточно страницы; ядро ждёт код-пароля — решим, когда его введут
let pageAlive = false
function judgeUpdate() {
  if (!pageAlive) return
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
  if (lock.locked || stage !== 'ready') throw new Error('Сейчас это действие недоступно')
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
  if (action !== 'restart' || news.state !== 'ready') throw new Error('Сейчас это действие недоступно')
  if (calling()) throw new Error('Сначала завершите звонок')
  log('перезапуск ради версии ' + news.version)
  app.relaunch()
  app.quit()
  return null
}
ipcMain.handle('update', (evt, action) => inTurn(() => updateAction(String(action))))

// ------------------------------------------------------------------ первый запуск

// Что показать окну: выбор, ожидание ответа (вместе с запросом), ввод кода или обычную работу
async function setupState() {
  if (lock.locked) return { stage: 'locked', ring }
  if (stage === 'choose' && lock.required && firstPasscode === null) return { stage: 'passcode' }
  if (stage !== 'pairing') return { stage }
  return { stage, request: await call('pair.request', { pending: await readPairing() }) }
}

// Связки ключей в системе нет (electron/lock.js): код-пароль задают до того, как появится личность. Пока её нет,
// код и заготовка подключения лежат только в памяти: на диске запереть их нечем. Закрыли Kot — начинают сначала
let firstPasscode = null
let openPairing = null

async function savePairing(text) {
  if (lock.required) openPairing = text
  else await secretfile.write(pendingFile, text)
}
const readPairing = () => (openPairing !== null ? openPairing : secretfile.read(pendingFile))
function dropPairing() {
  openPairing = null
  fs.rmSync(pendingFile, { force: true })
}

// Личность появилась: её секрет ложится на диск, а с код-паролем — запертым
async function keepSecret(secret) {
  await lock.save(secret, firstPasscode)
  firstPasscode = null
}

//   passcode задать код-пароль: спрашивается первым, если связки ключей в системе нет
//   create   новая личность на этом устройстве
//   pair     это второе устройство: создать его ключ и показать запрос
//   finish   ответ первого устройства получен: собрать секрет и запустить ядро
//   cancel   передумал подключать: вернуться к выбору
async function setup(action, payload) {
  await started
  if (action === 'state') return setupState()
  if (stage === 'ready' || stage === 'locked') throw new Error('Личность на этом устройстве уже есть')

  if (action === 'passcode' && stage === 'choose' && lock.required) {
    // Годится ли код, решает ядро: пробуем запереть им что-нибудь
    await call('secret.seal', { secret: 'Kot', passcode: String(payload.passcode || '') })
    firstPasscode = String(payload.passcode)
  } else if (stage === 'choose' && lock.required && firstPasscode === null) {
    throw new Error('Сначала задайте код-пароль')
  } else if (action === 'create' && stage === 'choose') {
    const secret = await call('secret.create')
    await keepSecret(secret)
    log('создана новая личность')
    await bootWith(secret)
  } else if (action === 'pair' && stage === 'choose') {
    const created = await call('pair.create')
    await savePairing(created.pending)
    stage = 'pairing'
  } else if (action === 'finish' && stage === 'pairing') {
    const secret = await call('pair.finish', { pending: await readPairing(), response: String(payload.response || '') })
    await keepSecret(secret)
    dropPairing()
    log('устройство подключено к существующей личности')
    await bootWith(secret)
  } else if (action === 'cancel' && stage === 'pairing') {
    dropPairing()
    stage = 'choose'
  } else {
    throw new Error('Сейчас это действие недоступно')
  }
  return setupState()
}

// ------------------------------------------------------------------ код-пароль и блокировка

// Закрыть окно. Страница загружается заново: вместе с прежней пропадает всё, что она показывала и помнила
async function lockNow() {
  if (!lock.enabled || lock.locked || stage !== 'ready') return
  if (calling()) throw new Error('Сначала завершите звонок')
  lock.locked = true
  secrets.close()
  toasts.cover()
  ring = null
  missedCall = null
  log('заблокировано')
  await loadPage()
}

async function unlock(passcode) {
  if (!lock.locked) return
  const secret = await lock.open(passcode)
  // Первый раз после запуска приложения: ядро ждало этого секрета
  if (stage === 'locked') await bootWith(secret)
  lock.locked = false
  ring = null
  log('разблокировано')
}

// Код забыт: стереть с этого устройства личность и переписку. Сначала убирается секрет — без него
// данные уже не прочесть, — потом сами данные. Оборвётся посередине — закончит следующий запуск
async function erase() {
  if (!lock.locked) throw new Error('Стереть данные можно, только когда приложение заблокировано')
  stopping = true
  try {
    await stopWorker()
    fs.renameSync(secretFile, erasedFile)
    finishErase()
  } finally {
    stopping = false
  }
  lock.reset()
  secrets.close()
  toasts.clear()
  profile = null
  ring = null
  missedCall = null
  callStage = null
  news = NO_NEWS
  startWorker()
  firstPasscode = null
  stage = 'choose'
  log('личность и переписка стёрты с этого устройства')
}

function finishErase() {
  fs.writeFileSync(erasedFile, Buffer.alloc(fs.statSync(erasedFile).size))
  fs.rmSync(coreDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  fs.rmSync(erasedFile, { force: true })
}

//   state      задан ли код и через сколько приложение закрывается само
//   set        задать код; change — сменить; remove — убрать. Два последних требуют нынешний код
//   autolock   через сколько закрываться без человека
//   lock       закрыть сейчас
//   unlock     открыть кодом; erase — код забыт, стереть данные. Отвечают тем же, что setup
async function lockAction(action, payload) {
  await started
  if (action === 'unlock') {
    await unlock(payload.passcode)
    return setupState()
  }
  if (action === 'erase') {
    await erase()
    return setupState()
  }
  if (stage !== 'ready' || lock.locked) throw new Error('Приложение заблокировано')
  if (action === 'set') await lock.set(payload.passcode)
  else if (action === 'change') await lock.change(payload.current, payload.passcode)
  else if (action === 'remove') {
    await lock.remove(payload.current)
    secrets.close()
  }
  else if (action === 'autolock') await lock.setAutoLock(payload.autoLock)
  else if (action === 'lock') await lockNow()
  else if (action !== 'state') throw new Error('Сейчас это действие недоступно')
  return lock.settings()
}

// Первый запуск и код-пароль меняют одно и то же, поэтому действия идут по одному: двойное нажатие
// не создаст две личности
let queue = Promise.resolve()
function inTurn(action) {
  const run = queue.then(action)
  queue = run.catch(() => {})
  return run.then(
    (result) => ({ ok: true, result }),
    (err) => ({ ok: false, error: err.message })
  )
}
ipcMain.handle('setup', (evt, action, payload) => inTurn(() => setup(String(action), payload || {})))
ipcMain.handle('lock', (evt, action, payload) => inTurn(() => lockAction(String(action), payload || {})))

// Пароли чата «Сохранённые» (electron/secrets.js). action: state, open, read, copy
async function secretAction(action, payload) {
  await started
  if (stage !== 'ready' || lock.locked) throw new Error('Приложение заблокировано')
  return secrets.action(action, payload)
}
ipcMain.handle('secret', (evt, action, payload) => inTurn(() => secretAction(String(action), payload || {})))

// ------------------------------------------------------------------ окно

// Страница спрашивает это первым делом: раз спросила, её код работает
ipcMain.handle('info', () => {
  pageAlive = true
  judgeUpdate()
  return { name: args.name, version: pkg.version }
})

// Ответ всегда объект { ok, ... }: так текст ошибки доходит до окна без обёрток Electron
ipcMain.handle('rpc', async (evt, method, params) => {
  try {
    if (!WINDOW_METHODS.has(method)) throw new Error('Неизвестная команда: ' + method)
    await started
    if (lock.locked) throw new Error('Приложение заблокировано')
    if (stage !== 'ready') throw new Error('На этом устройстве ещё нет личности')
    let sent = params || {}
    secrets.check(method, sent)
    if (method === 'file.send') sent = files.resolve(sent)
    const result = await call(method, sent)
    if (method === 'file.send') files.done(sent.ticket)
    // Закрыли, пока ядро отвечало
    if (lock.locked) throw new Error('Приложение заблокировано')
    if (method === 'call.state' && result === null && missedCall !== null) {
      const missed = missedCall
      missedCall = null
      return { ok: true, result: missed }
    }
    return { ok: true, result }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('copy', (evt, text) => clipboard.writeText(String(text)))

// Файлы сообщений: action save — «Сохранить как…», open — открыть, show — показать в папке; у картинок — savePicture
// и copyPicture, в буфер обмена. Ответ { ok, result } или { ok: false, error }
async function withCore(fn) {
  try {
    await started
    if (lock.locked) throw new Error('Приложение заблокировано')
    if (stage !== 'ready') throw new Error('На этом устройстве ещё нет личности')
    return { ok: true, result: await fn() }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}
ipcMain.handle('files', (evt, action, payload) => withCore(() => files.action(String(action), payload || {})))
// Человек выбрал файл или бросил его на окно: путь узнал preload, окно получит ярлык (electron/files.js)
ipcMain.handle('files-offer', (evt, where) => withCore(() => files.offer(where)))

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
// а прячет: сообщения приходят, звонки звонят. Щелчок по значку возвращает окно, в его меню
// «Открыть Kot» и «Выйти». Есть непрочитанное — у манула красная точка, число в подсказке.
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

function createTray() {
  if (args.hidden && !args.tray) return
  // Непрочитанное могло прийти раньше, чем появился значок: он сразу с кружком
  tray = new Tray(trayFile(trayState.image))
  tray.setToolTip(trayState.tooltip)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Открыть Kot', click: showWindow },
      { type: 'separator' },
      { label: 'Выйти', click: () => app.quit() }
    ])
  )
  tray.on('click', showWindow)
}

function showWindow() {
  // Скрытое окно самопроверки на экран не выводим
  if (!win || win.isDestroyed() || args.hidden) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

// Сколько непрочитанных сообщений во всех чатах и стоит ли «Не беспокоить»: присылает окно
function setUnread(count, quiet) {
  const next = Number.isInteger(count) && count > 0 ? count : 0
  const hush = quiet === true
  if (next === unread && hush === unreadQuiet) return
  unread = next
  unreadQuiet = hush
  // Что должно быть на значке, помним и без него: значок, созданный позже, возьмёт это отсюда
  const image = next > 0 ? trayBadge(next, hush) : 'tray'
  const changed = image !== trayState.image
  trayState.image = image
  trayState.tooltip = next > 0 ? trayTitle + ' — непрочитанных: ' + next : trayTitle
  if (tray === null) return
  if (changed) tray.setImage(trayFile(image))
  tray.setToolTip(trayState.tooltip)
}
ipcMain.on('unread', (evt, count, quiet) => {
  if (win && !win.isDestroyed() && evt.sender === win.webContents) setUnread(count, quiet)
})

function trayHint() {
  if (tray === null || args.hidden || fs.existsSync(trayHintFile)) return
  try {
    fs.writeFileSync(trayHintFile, new Date().toISOString())
  } catch {
    // Отметку не записали: подсказка покажется ещё раз, это не беда
  }
  const title = 'Kot работает в трее'
  const content = 'Сообщения и звонки приходят. Открыть — щелчок по манулу, выйти — правой кнопкой, «Выйти».'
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
        await queue
        reply({ ok: true, value: lock.locked })
      } else if (message.cmd === 'tray') {
        // Значок в трее и окно: есть ли значок, что на нём и есть ли такой файл, спрятано ли окно.
        // message.image — спросить про файл другого значка (unread-9plus и т. п.): лежат ли все в сборке
        const alive = win !== null && !win.isDestroyed()
        const exists = fs.existsSync(trayFile(typeof message.image === 'string' ? message.image : trayState.image))
        reply({ ok: true, value: { tray: tray !== null, ...trayState, unread, quiet: unreadQuiet, exists, visible: alive && win.isVisible(), destroyed: !alive } })
      } else if (message.cmd === 'toasts') {
        // Напоминания: какие уведомления сейчас показаны. click и action — нажать на уведомление или на его кнопку
        const shown = testToasts.filter((toast) => toast.open)
        if (message.action === 'click') shown[message.index].click()
        else if (message.action === 'button') shown[message.index].action({ actionIndex: message.button })
        reply({ ok: true, value: shown.map(({ options }) => ({ title: options.title, body: options.body, buttons: (options.actions || []).map(({ text }) => text) })) })
      } else if (message.cmd === 'secrets') {
        // Пароли: что в буфере обмена; expire — прошло 5 минут; wipe — прошло 30 секунд после копирования
        if (message.action === 'expire') secrets.close()
        else if (message.action === 'wipe') await secrets.wipe()
        reply({ ok: true, value: { ...secrets.state(), clipboard: testClip.text } })
      } else if (message.cmd === 'files') {
        // Файлы: выдать ярлык на файл с диска, как если бы его выбрали; что открыли бы и показали бы в Проводнике
        if (message.action === 'offer') reply({ ok: true, value: await files.offer(message.path) })
        else reply({ ok: true, value: { ...filesSeen, downloads: path.join(dataDir, 'test-downloads') } })
      } else if (message.cmd === 'pick') {
        // Выбрать файлы в поле выбора файла окна, как это сделал бы человек: у файлов будет настоящий путь
        const dbg = win.webContents.debugger
        if (!dbg.isAttached()) dbg.attach('1.3')
        const { root } = await dbg.sendCommand('DOM.getDocument', { depth: 0 })
        const { nodeId } = await dbg.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: message.selector })
        if (!nodeId) throw new Error('Нет поля ' + message.selector)
        await dbg.sendCommand('DOM.setFileInputFiles', { nodeId, files: message.files })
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
    started = start()
    try {
      await started
      await createWindow()
      createTray()
      setImmediate(refreshShortcuts)
      // profile есть, только если личность на этом устройстве уже была
      selftestSend({ event: 'ready', stage, profile })
    } catch (err) {
      log('запуск не удался: ' + err.message)
      selftestSend({ event: 'failed', text: err.message })
      // Связку ключей не открыли: новая версия тут ни при чём
      if (err.keyring !== true && giveUp()) return
      if (!args.hidden) dialog.showErrorBox('Kot не запустился', err.message)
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
    // Скопированный пароль не переживает Kot
    secrets
      .wipe()
      .catch(() => {})
      .then(stopWorker)
      .then(() => app.quit())
  })
}
