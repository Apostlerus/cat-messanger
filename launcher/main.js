// Запускатель собранного приложения: лежит в resources/app, с него начинает Electron.
//
// Сам код Kot лежит рядом, в resources/kot. Новая версия (её скачивает core/updates.js) ждёт
// в resources/kot.next, и запускатель ставит её на место прежней до того, как код Kot загружен.
// Прежняя версия остаётся в resources/kot.prev: если новая не запускается, запускатель вернёт её.
//
// Меняется только содержимое resources/kot, а путь к Kot.exe остаётся прежним (в версиях до 0.8.1
// так же не менялся путь к bare.exe). Это важно: разрешение брандмауэра Windows привязано к полному пути программы.
// В Linux (с 0.24.0) всё то же самое, только программа называется Kot.
//
// Этот файл обновлениями НЕ меняется: его получают только с полной сборкой. Поэтому он маленький,
// ни от чего не зависит, а имена папок и вид kot.json — договор с кодом Kot (electron/update.js).
//
// kot.json: { trial, starts, bad }
//   trial   версия, которая поставлена, но ещё не показала, что работает
//   starts  сколько раз её запускали. Код Kot снимает trial, когда окно открылось и ядро заработало
//   bad     версия, от которой пришлось отказаться: второй раз её не ставят
const fs = require('fs')
const path = require('path')
const { app } = require('electron')

const ROOT = path.join(__dirname, '..')
const at = (name) => path.join(ROOT, name)
const CODE = at('kot')
const NEXT = at('kot.next')
const PREV = at('kot.prev')
const BAD = at('kot.bad')
const STATE = at('kot.json')

// Столько раз новую версию запускают, прежде чем вернуть прежнюю
const MAX_STARTS = 2
// Сколько экземпляров (Kot.exe --name …) различает запускатель
const SLOTS = 8
// Открыть файл так, чтобы больше никто его не открыл (libuv, UV_FS_O_EXLOCK). Система снимает
// такой запрет сама, даже если процесс убили
const EXCLUSIVE = fs.constants.O_RDWR | fs.constants.O_CREAT | 0x10000000

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const log = (text) => console.log('[launcher] ' + text)

// Только что записанную папку может держать антивирус: пробуем ещё, но не дольше двух секунд
function rename(from, to) {
  for (let left = 20; ; left--) {
    try {
      return fs.renameSync(from, to)
    } catch (err) {
      if (left === 0 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err
      sleep(100)
    }
  }
}
const remove = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8')) || {}
  } catch {
    return {}
  }
}
function writeState(state) {
  fs.writeFileSync(STATE + '.tmp', JSON.stringify(state))
  fs.renameSync(STATE + '.tmp', STATE)
}

function versionOf(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version
  } catch {
    return null
  }
}

// Занимает место работающего экземпляра и отвечает, один ли он. Windows позволяет переименовать папку,
// из которой идёт программа, поэтому без этой проверки второй щелчок по значку подменил бы код
// под уже открытым Kot
function alone() {
  if (process.platform === 'linux') return !another()
  let mine = null
  let others = 0
  for (let i = 0; i < SLOTS; i++) {
    try {
      const fd = fs.openSync(at('kot.lock' + i), EXCLUSIVE)
      // Свой файл остаётся открытым, пока приложение работает
      if (mine === null) mine = fd
      else fs.closeSync(fd)
    } catch {
      others++
    }
  }
  return mine !== null && others === 0
}

// В Linux файл нельзя открыть так, чтобы его больше никто не открыл. Зато видно, из какого файла работает каждый
// процесс. Вспомогательные (--type=…) не в счёт: они есть у каждого Kot, и у этого тоже
function another() {
  return fs.readdirSync('/proc').some((name) => {
    if (!/^\d+$/.test(name) || Number(name) === process.pid) return false
    try {
      return fs.readlinkSync('/proc/' + name + '/exe') === process.execPath && !/(^|[\0 ])--type=/.test(fs.readFileSync('/proc/' + name + '/cmdline', 'utf8'))
    } catch {
      return false
    }
  })
}

function install(state) {
  const version = versionOf(NEXT)
  remove(PREV)
  // Сначала запись, потом папки: оборвётся посередине — следующий запуск доведёт дело до конца
  writeState({ trial: version, starts: 0, bad: state.bad })
  if (fs.existsSync(CODE)) rename(CODE, PREV)
  try {
    rename(NEXT, CODE)
  } catch (err) {
    rename(PREV, CODE)
    throw err
  }
  log('поставлена версия ' + version)
}

function rollBack() {
  const version = versionOf(CODE)
  remove(BAD)
  rename(CODE, BAD)
  rename(PREV, CODE)
  writeState({ bad: version })
  remove(BAD)
  log('версия ' + version + ' не запускается, возвращена ' + versionOf(CODE))
}

// Пробная ли версия стоит сейчас, и есть ли к чему вернуться
const onTrial = (state) => state.trial !== undefined && state.trial === versionOf(CODE) && fs.existsSync(PREV)

function prepare() {
  // Подмена папок оборвалась посередине
  if (!fs.existsSync(CODE) && !fs.existsSync(NEXT)) rename(PREV, CODE)

  let state = readState()
  if (onTrial(state) && state.starts >= MAX_STARTS) rollBack()
  else if (fs.existsSync(NEXT)) install(state)

  state = readState()
  if (onTrial(state)) writeState({ ...state, starts: (state.starts || 0) + 1 })
}

// Служебный запуск установщика Windows: приложение сразу завершится, трогать нечего
const service = process.argv.some((arg) => arg.startsWith('--squirrel-') && arg !== '--squirrel-firstrun')
const free = !service && alone()
if (free) {
  try {
    prepare()
  } catch (err) {
    // Не вышло сейчас — выйдет в другой раз: работает та версия, что на месте
    log('обновление не поставлено: ' + err.message)
  }
}

try {
  const pkg = JSON.parse(fs.readFileSync(path.join(CODE, 'package.json'), 'utf8'))
  require(path.join(CODE, pkg.main))
} catch (err) {
  if (!free || !onTrial(readState())) throw err
  log('новая версия упала при запуске: ' + err.message)
  rollBack()
  app.relaunch()
  app.exit(0)
}
