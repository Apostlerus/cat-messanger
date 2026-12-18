// Чем Kot в Linux отличается от Kot в Windows (с 0.24.0). Всё, что зависит от системы и нужно в нескольких местах.
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const linux = process.platform === 'linux'

// Какие ещё Kot открыты из этой же программы: номера процессов. В Windows это видно по файлам, которые нельзя
// открыть дважды. В Linux такого запрета нет, зато о каждом процессе известно, из какого файла он работает.
// Вспомогательные процессы (--type=…) есть у каждого Kot, они не в счёт.
// То же самое, своей копией, умеет запускатель (launcher/main.js): от кода Kot он не зависит
function others() {
  const found = []
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name) || Number(name) === process.pid) continue
    try {
      if (fs.readlinkSync('/proc/' + name + '/exe') !== process.execPath) continue
      if (!/(^|[\0 ])--type=/.test(fs.readFileSync('/proc/' + name + '/cmdline', 'utf8'))) found.push(Number(name))
    } catch {
      // Процесс чужой или уже вышел
    }
  }
  return found
}

// Работает ли ещё процесс с этим номером. В Linux вышедший остаётся в списке, пока его не уберёт тот, кто его
// запустил (состояние Z): работать он уже не будет
function alive(pid) {
  if (pid === undefined) return false
  try {
    process.kill(pid, 0)
    return !linux || !/^\d+ \(.*\) Z/s.test(fs.readFileSync('/proc/' + pid + '/stat', 'utf8'))
  } catch {
    return false
  }
}

// Папка для данных программ, которая не переезжает на другие компьютеры: то же, что %LOCALAPPDATA% в Windows
function dataHome() {
  const { XDG_DATA_HOME } = process.env
  return XDG_DATA_HOME && path.isAbsolute(XDG_DATA_HOME) ? XDG_DATA_HOME : path.join(os.homedir(), '.local', 'share')
}

// Показывает ли рабочий стол значки в трее. Есть не везде: в GNOME это расширение, и в Ubuntu оно включено,
// а в Debian нет. Сам Electron об этом не говорит: значок создаётся и без трея, его просто никто не рисует.
// Спрашиваем каждый раз, когда это важно: панель могли включить и выключить. Ответ занимает миллисекунды
function hasTray() {
  const watcher = 'org.kde.StatusNotifierWatcher'
  const ask = ['--session', '--print-reply=literal', '--dest=' + watcher, '/StatusNotifierWatcher', 'org.freedesktop.DBus.Properties.Get', 'string:' + watcher, 'string:IsStatusNotifierHostRegistered']
  const { stdout } = spawnSync('dbus-send', ask, { encoding: 'utf8', timeout: 1000 })
  return /boolean true/.test(stdout || '')
}

module.exports = { linux, others, alive, dataHome, hasTray }
