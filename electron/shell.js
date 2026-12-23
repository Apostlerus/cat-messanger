// Новый Electron на место прежнего (с 0.23.0).
//
// Собирает и проверяет его ядро (core/updates.js, worker/shell.js): готовый ждёт в resources/shell.next. Ставим его
// в самом начале запуска, пока окна нет и других процессов Kot нет: файлы прежнего уходят в resources/shell.prev,
// файлы нового встают на их место. Windows и Linux дают переименовать и те, из которых идёт работающая программа,
// поэтому подмена занимает миллисекунды, а путь к Kot.exe остаётся прежним: на него у брандмауэра правило.
//
// Новый Kot.exe запускает страж (electron/guard.js): он работает на прежнем Electron, из resources/shell.prev.
// Если новый не дошёл до окна, страж возвращает прежний и запускает его.
//
// resources/shell.json — их общий файл: { names, guard, to, fresh, tries, starts, confirmed }
//   names      что из папки программы принадлежит работающему Electron: по этому списку его и меняют
//   guard      номер процесса стража
//   to, fresh  какой Electron ставится вместо него и что принадлежит ему
//   tries      сколько раз его пробовали поставить
//   starts     сколько раз он запускался без стража и до окна не дошёл: стража могли закрыть вместе с компьютером
//   confirmed  какой Electron дошёл до окна: запись от него, и страж больше не нужен
const { app } = require('electron')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const { ROOT, installed, pause } = require('./update')
const { linux, others, alive } = require('./linux')
const { t } = require('../core/lang')

const HOME = path.dirname(process.execPath)
const at = (name) => path.join(ROOT, name)
const NEXT = at('shell.next')
const PREV = at('shell.prev')
const STATE = at('shell.json')
const MAX_TRIES = 3
const MAX_STARTS = 2
// Столько экземпляров различает запускатель (launcher/main.js)
const SLOTS = 8
const EXCLUSIVE = fs.constants.O_RDWR | fs.constants.O_CREAT | 0x10000000

// Что принадлежало Electron в полной сборке. Список нужен один раз: дальше его помнит shell.json.
// Рядом могут лежать чужие файлы — установщика или самого человека: их не трогаем
const COMMON = [
  path.basename(process.execPath), 'LICENSE', 'LICENSES.chromium.html', 'chrome_100_percent.pak', 'chrome_200_percent.pak', 'icudtl.dat',
  'locales', 'resources.pak', 'snapshot_blob.bin', 'v8_context_snapshot.bin', 'version', 'vk_swiftshader_icd.json'
]
const FIRST = [
  ...COMMON,
  ...(linux
    ? ['chrome-sandbox', 'chrome_crashpad_handler', 'libffmpeg.so', 'libvk_swiftshader.so', 'libvulkan.so.1']
    : ['d3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll', 'electron_wer.dll', 'ffmpeg.dll', 'libEGL.dll', 'libGLESv2.dll', 'vk_swiftshader.dll', 'vulkan-1.dll'])
]

const log = (text) => console.log('[shell] ' + text)

function read() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8')) || {}
  } catch {
    return {}
  }
}
function write(state) {
  fs.writeFileSync(STATE + '.tmp', JSON.stringify(state))
  fs.renameSync(STATE + '.tmp', STATE)
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
// Только что записанный файл может держать антивирус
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

// Открыт ли Kot из этой папки ещё раз. Одно из мест занял запускатель этого самого запуска
function alone() {
  if (linux) return others().length === 0
  let busy = 0
  for (let i = 0; i < SLOTS; i++) {
    try {
      fs.closeSync(fs.openSync(at('kot.lock' + i), EXCLUSIVE))
    } catch {
      busy++
    }
  }
  return busy <= 1
}

function versionIn(dir) {
  try {
    return fs.readFileSync(path.join(dir, 'version'), 'utf8').trim()
  } catch {
    return null
  }
}

// Меняет файлы местами. Не вышло посередине — возвращает всё, как было
function exchange(names, fresh) {
  const moved = []
  const move = (from, to) => {
    rename(from, to)
    moved.push([from, to])
  }
  fs.rmSync(PREV, { recursive: true, force: true })
  fs.mkdirSync(PREV)
  // Kot.exe уходит последним и приходит первым: без него Kot не открыть вовсе
  const exe = path.basename(process.execPath)
  const last = (list) => [...list.filter((name) => name !== exe), exe]
  const undo = () => {
    for (const [from, to] of moved.reverse()) rename(to, from)
  }
  try {
    for (const name of last(names)) if (fs.existsSync(path.join(HOME, name))) move(path.join(HOME, name), path.join(PREV, name))
    for (const name of last(fresh).reverse()) move(path.join(NEXT, name), path.join(HOME, name))
  } catch (err) {
    undo()
    throw err
  }
  return undo
}

// Запускает стража на прежнем Electron. Он дождётся, пока этот процесс выйдет, и откроет новый Kot.exe под присмотром,
// а если просят вернуть (back) — сразу вернёт прежний. Отвечает номером процесса стража, undefined — не запустился
function watch({ to, names, fresh }, back = false) {
  const task = { pid: process.pid, root: ROOT, exe: process.execPath, args: process.argv.slice(1), cwd: process.cwd(), to, names: fresh, old: names, back }
  const child = spawn(path.join(PREV, path.basename(process.execPath)), [path.join(__dirname, 'guard.js'), JSON.stringify(task)], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  })
  child.on('error', () => {})
  child.unref()
  return child.pid
}

// Идёт ли сейчас первый запуск нового Electron, который ещё ничем себя не показал
const onTrial = (state) => state.to === process.versions.electron && fs.existsSync(path.join(PREV, path.basename(process.execPath)))

// Новый Electron запускается без стража: считаем запуски и, если до окна он не доходит, возвращаем прежний сами
function unguarded(state) {
  if (!onTrial(state) || alive(state.guard)) return false
  const starts = (state.starts || 0) + 1
  write({ ...state, starts })
  if (starts <= MAX_STARTS || watch(state, true) === undefined) return false
  log('Electron ' + state.to + ' не работает, возвращаю прежний')
  app.exit(0)
  return true
}

// Ставит новый Electron, если он готов. true — поставлен, этот запуск кончился
function swap() {
  if (!installed) return false
  // Служебный запуск установщика Windows сразу завершится, а при втором открытом Kot менять нельзя
  if (process.argv.some((arg) => arg.startsWith('--squirrel-') && arg !== '--squirrel-firstrun') || !alone()) return false
  const state = read()
  try {
    if (unguarded(state)) return true
  } catch {}
  const to = versionIn(NEXT)
  if (to === null || to === process.versions.electron) return false
  const tries = state.to === to ? state.tries || 0 : 0
  try {
    // Так и не встал: отказываемся от него, чтобы плашка не звала перезапуститься снова и снова
    if (tries >= MAX_TRIES) {
      fs.writeFileSync(at('shell.bad'), to)
      fs.rmSync(NEXT, { recursive: true, force: true })
      return false
    }
    const names = state.names || FIRST
    const fresh = fs.readdirSync(NEXT).filter((name) => name !== 'resources')
    const plan = { names, to, fresh, tries: tries + 1 }
    write(plan)
    const undo = exchange(names, fresh)
    const guard = watch(plan)
    if (guard === undefined) {
      undo()
      throw new Error(t('страж не запустился'))
    }
    write({ ...plan, guard })
    // Этот запуск новой версии кода не в счёт: до окна он и не должен был дойти
    pause()
    log('Electron ' + process.versions.electron + ' заменён на ' + to)
    app.exit(0)
    return true
  } catch (err) {
    log('новый Electron не поставлен: ' + err.message)
    return false
  }
}

// Окно открылось: этот Electron работает. Прежний больше не нужен, но страж ещё несколько секунд идёт из его папки
let judged = false
function confirm() {
  if (!installed || judged) return
  judged = true
  const { names, to, fresh } = read()
  const { electron } = process.versions
  if (to === electron) {
    try {
      write({ names: fresh || names, confirmed: electron })
    } catch {}
  }
  setTimeout(clean, 15000).unref()
}

// Kot в этом Electron не запустился. Отвечает true, если надо выйти: прежний вернёт страж
function fail() {
  if (!installed || judged) return false
  const state = read()
  return onTrial(state) && (alive(state.guard) || watch(state, true) !== undefined)
}

async function clean() {
  for (const name of ['shell.prev', 'shell.old']) await fs.promises.rm(at(name), { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }).catch(() => {})
}

module.exports = { swap, confirm, fail }
