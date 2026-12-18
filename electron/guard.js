// Страж нового Electron (electron/shell.js). Работает как обычный Node на прежнем Electron, из resources/shell.prev:
// ждёт, пока закроется тот Kot, который его запустил, открывает новый и смотрит, дошёл ли он до окна.
// Не дошёл — возвращает прежний Electron на место, запоминает негодный в resources/shell.bad и открывает Kot снова.
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')

// pid    кто запустил; root — папка resources; exe, args, cwd — как открыть Kot
// to     какой Electron поставлен; names — его файлы в папке программы; old — файлы прежнего
// back   не пробовать новый, а сразу вернуть прежний
const { pid, root, exe, args, cwd, to, names, old, back } = JSON.parse(process.argv[2])
const HOME = path.dirname(exe)
const PREV = path.join(root, 'shell.prev')
const OLD = path.join(root, 'shell.old')
const STATE = path.join(root, 'shell.json')

const STEP = 250
// Столько ждём окно нового Kot, и столько — не откроется ли он сам ещё раз: запускатель, вернув прежний код,
// перезапускает приложение
const LIMIT = 2 * 60 * 1000
const QUIET = 4000

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function alive() {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
// Файл программы, которая работает, на запись не открыть
function running() {
  try {
    fs.closeSync(fs.openSync(exe, 'r+'))
    return false
  } catch (err) {
    return err.code !== 'ENOENT'
  }
}
function confirmed() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8')).confirmed === to
  } catch {
    return false
  }
}
async function rename(from, to) {
  for (let left = 50; ; left--) {
    try {
      return fs.renameSync(from, to)
    } catch (err) {
      if (left === 0) throw err
      await pause(100)
    }
  }
}

function open() {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(exe, args, { cwd, detached: true, stdio: 'ignore', env })
  child.on('error', () => {})
  child.unref()
  return child
}

async function works() {
  const child = open()
  const started = Date.now()
  for (let quiet = 0; ; quiet += STEP) {
    await pause(STEP)
    if (confirmed()) return true
    if (running()) quiet = 0
    if (quiet >= QUIET) return false
    if (Date.now() - started < LIMIT) continue
    try {
      child.kill()
    } catch {}
    for (let i = 0; i < 40 && running(); i++) await pause(STEP)
    return false
  }
}

async function restore() {
  fs.rmSync(OLD, { recursive: true, force: true })
  fs.mkdirSync(OLD)
  // Kot.exe — последним: пока его нет, человек Kot не откроет
  const last = (list) => list.sort((a, b) => (a === path.basename(exe)) - (b === path.basename(exe)))
  for (const name of last(names)) if (fs.existsSync(path.join(HOME, name))) await rename(path.join(HOME, name), path.join(OLD, name))
  for (const name of last(fs.readdirSync(PREV))) await rename(path.join(PREV, name), path.join(HOME, name))
  fs.writeFileSync(path.join(root, 'shell.bad'), to)
  fs.writeFileSync(STATE, JSON.stringify({ names: old }))
}

async function main() {
  while (alive()) await pause(50)
  if (!back && (await works())) return
  await restore()
  open()
}

main().then(
  () => process.exit(0),
  () => process.exit(1)
)
