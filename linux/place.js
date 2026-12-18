// Переносит Kot из пакета .deb (/usr/lib/kot) в домашнюю папку, откуда он работает и где сам обновляется.
// Запускает его linux/kot.sh, когда домашней копии нет или поставлен другой пакет:
//   ELECTRON_RUN_AS_NODE=1 Kot place.js <папка пакета> <домашняя папка программы>
//
// Обновление по сети могло уйти дальше пакета: тогда домашняя копия остаётся. Не трогаем её и пока Kot открыт:
// перенесём в другой раз. Данные Kot лежат отдельно, в kot-data, сюда они не попадают.
const fs = require('fs')
const path = require('path')

const [seed, home] = process.argv.slice(2)
const MARK = 'package-version'
const fresh = home + '.new-' + process.pid

const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}
const codeVersion = (dir) => {
  try {
    return JSON.parse(read(path.join(dir, 'resources', 'kot', 'package.json'))).version.split('.').map(Number)
  } catch {
    return null
  }
}
const newer = (a, b) => {
  const at = [0, 1, 2].find((i) => a[i] !== b[i])
  return at !== undefined && a[at] > b[at]
}
const alive = (pid) => fs.existsSync('/proc/' + pid)

// Открыт ли Kot из домашней папки
const opened = () =>
  fs.readdirSync('/proc').some((name) => {
    try {
      return /^\d+$/.test(name) && fs.readlinkSync('/proc/' + name + '/exe') === path.join(fs.realpathSync(home), 'Kot')
    } catch {
      return false
    }
  })

// Прежние переносы, которые оборвались
function sweep() {
  const base = path.basename(home) + '.'
  for (const name of fs.readdirSync(path.dirname(home))) {
    const match = /^(new|old)-(\d+)$/.exec(name.startsWith(base) ? name.slice(base.length) : '')
    if (match !== null && !alive(match[2])) fs.rmSync(path.join(path.dirname(home), name), { recursive: true, force: true })
  }
}

function place() {
  fs.mkdirSync(path.dirname(home), { recursive: true })
  sweep()
  const mine = codeVersion(home)
  if (mine !== null && fs.existsSync(path.join(home, 'Kot'))) {
    if (opened()) return
    if (newer(mine, codeVersion(seed))) return fs.copyFileSync(path.join(seed, MARK), path.join(home, MARK))
  }
  fs.cpSync(seed, fresh, { recursive: true })
  // Щёлкнули по значку дважды: второй Kot мог успеть раньше
  if (read(path.join(home, MARK)) === read(path.join(seed, MARK))) return
  const old = home + '.old-' + process.pid
  if (fs.existsSync(home)) fs.renameSync(home, old)
  fs.renameSync(fresh, home)
  fs.rmSync(old, { recursive: true, force: true })
}

try {
  place()
} catch (err) {
  console.error('Kot не перенесён в домашнюю папку: ' + err.message)
  process.exitCode = 1
} finally {
  fs.rmSync(fresh, { recursive: true, force: true })
}
