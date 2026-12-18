// Обновление со стороны главного процесса: что работает сейчас и чем кончился запуск новой версии.
//
// Скачивает и собирает новую версию ядро (core/updates.js), ставит её запускатель (launcher/main.js).
// Здесь — их общий файл resources/kot.json: запускатель ждёт в нём ответа, работает ли поставленная версия.
const { app } = require('electron')
const fs = require('fs')
const path = require('path')
const { linux, others } = require('./linux')
const pkg = require('../package.json')

// Папка resources собранного приложения: рядом с папкой кода лежит запускатель
const ROOT = path.join(__dirname, '..', '..')
const STATE = path.join(ROOT, 'kot.json')
const installed = app.isPackaged && path.basename(path.join(__dirname, '..')) === 'kot' && fs.existsSync(path.join(ROOT, 'app', 'main.js'))

function read() {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8')) || {}
  } catch {
    return {}
  }
}
function write(state) {
  try {
    fs.writeFileSync(STATE + '.tmp', JSON.stringify(state))
    fs.renameSync(STATE + '.tmp', STATE)
  } catch {}
}
const onTrial = (state) => state.trial === pkg.version

// Обновлением занимается один экземпляр. Второй из той же папки (Kot.exe --name …) собирал бы новую версию
// в том же месте, и они портили бы её друг другу. Файл открыт так, что второй раз его не открыть
// (libuv, UV_FS_O_EXLOCK), и остаётся открытым до выхода
const EXCLUSIVE = fs.constants.O_RDWR | fs.constants.O_CREAT | 0x10000000
let claimed = null
function claim() {
  if (claimed !== null) return true
  if (linux) return claimByNumber()
  try {
    claimed = fs.openSync(path.join(ROOT, 'kot.update.lock'), EXCLUSIVE)
  } catch (err) {
    // Занят другим экземпляром. Прочие отказы значат, что сюда нельзя писать: об этом человеку скажет ядро
    return err.code !== 'EBUSY'
  }
  return true
}

// В Linux такого запрета нет: в файле записан номер процесса того, кто занял. Он вышел — место свободно
function claimByNumber() {
  const file = path.join(ROOT, 'kot.update.lock')
  for (let i = 0; i < 2; i++) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: 'wx' })
      claimed = file
      return true
    } catch (err) {
      if (err.code !== 'EEXIST') return true
      if (others().includes(Number(fs.readFileSync(file, 'utf8')))) return false
      fs.rmSync(file, { force: true })
    }
  }
  return false
}

// Что нужно ядру, чтобы искать обновления. null — обновляться некуда: приложение запущено из проекта,
// собрано без запускателя, ключ выпуска ещё не создан или обновлением занят другой экземпляр
function options() {
  if (!installed || !pkg.releaseKey || !claim()) return null
  return { key: pkg.releaseKey, reserve: pkg.reserveKey || null, root: ROOT, version: pkg.version, electron: process.versions.electron, platform: process.platform + '-' + process.arch, bad: read().bad || null }
}

// Новая версия дошла до рабочего окна с работающим ядром: возвращать прежнюю не понадобится
function confirm() {
  if (!installed) return
  const state = read()
  if (onTrial(state)) write({ bad: state.bad })
}

// Дошла до окна, но ядро ещё не запускалось: его открывает код-пароль. Человек может и не ввести его
// два раза подряд, и это не повод возвращать прежнюю версию
function pause() {
  if (!installed) return
  const state = read()
  if (onTrial(state)) write({ ...state, starts: 0 })
}

// Новая версия не смогла запуститься. Отвечает true, если её надо перезапустить: прежнюю вернёт запускатель
function fail() {
  if (!installed) return false
  const state = read()
  if (!onTrial(state) || !fs.existsSync(path.join(ROOT, 'kot.prev'))) return false
  write({ ...state, starts: Number.MAX_SAFE_INTEGER })
  return true
}

module.exports = { ROOT, installed, options, confirm, pause, fail }
