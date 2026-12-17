// Значок в ярлыках Kot и на кнопке в панели задач после обновления по сети.
//
// Ярлыки в «Пуске» и на рабочем столе ставит установщик (Update.exe), и значок у них берётся из Kot.exe,
// который лежит рядом с Update.exe. Обновление по сети меняет приложение, но не этот Kot.exe. Поэтому
// ярлыки остались бы со значком той версии, которую ставили установщиком. Кнопка Kot на панели задач
// тоже: Windows берёт её значок из ярлыка с тем же AppUserModelId, а не из окна.
//
// Поэтому установленное приложение при каждом запуске кладёт свой значок рядом с Update.exe и ставит его
// своим ярлыкам. Файл назван по отпечатку рисунка: Windows запоминает значки по пути к файлу, и новый
// рисунок под прежним именем не показала бы. Остальные свойства ярлыка, в том числе AppUserModelId, не
// меняются. Чужие ярлыки не трогаются: только те, что ведут на этот Kot.exe.
const { shell } = require('electron')
const path = require('path')
const fs = require('fs')
const crypto = require('crypto')

// Свои файлы значков рядом с Update.exe
const OWN = /^kot-[0-9a-f]{8}\.ico$/

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

// Где искать ярлыки: «Пуск» (установщик кладёт ярлык в папку с именем автора), рабочий стол
// и закреплённые на панели задач
function places({ appData, desktop, name, authors }) {
  const programs = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  return [
    path.join(programs, name + '.lnk'),
    path.join(programs, authors, name + '.lnk'),
    path.join(desktop, name + '.lnk'),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar', name + '.lnk')
  ]
}

// root — папка с Update.exe, exe — имя Kot.exe, source — значок этой версии, links — пути к возможным ярлыкам.
// Возвращает путь к значку и список ярлыков, которым его поставили
function refresh({ root, exe, source, links }) {
  const data = fs.readFileSync(source)
  const icon = path.join(root, 'kot-' + crypto.createHash('sha256').update(data).digest('hex').slice(0, 8) + '.ico')
  const fresh = !fs.existsSync(icon)
  if (fresh) fs.writeFileSync(icon, data)
  for (const file of fs.readdirSync(root)) {
    if (OWN.test(file) && !same(path.join(root, file), icon)) fs.rmSync(path.join(root, file), { force: true })
  }
  const target = path.join(root, exe)
  const changed = []
  for (const link of links) {
    if (!fs.existsSync(link)) continue
    let info
    try {
      info = shell.readShortcutLink(link)
    } catch {
      continue
    }
    if (!same(info.target, target) || same(info.icon, icon)) continue
    if (shell.writeShortcutLink(link, 'update', { icon, iconIndex: 0 })) changed.push(link)
  }
  return { icon, fresh, changed }
}

// Удаление программы: свои значки убрать вместе с ней
function remove(root) {
  for (const file of fs.readdirSync(root)) if (OWN.test(file)) fs.rmSync(path.join(root, file), { force: true })
}

module.exports = { places, refresh, remove }
