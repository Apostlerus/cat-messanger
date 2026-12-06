// Запускает скрипт под Node 22 или новее, даже если npm работает на более старом Node.
//
//   node scripts/node22.js <скрипт> [аргументы]
//
// Зачем: модули Holepunch под Node 20 на Windows падают без сообщения, а переключать
// глобальную версию ради одного проекта неудобно. Где ищем Node 22:
//   1. текущий процесс, если он уже подходит;
//   2. переменная окружения MESSENGER_NODE (полный путь к node.exe);
//   3. папка nvm for Windows: %NVM_HOME% или %LOCALAPPDATA%\nvm.
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const MIN = 22
const major = (version) => Number(String(version).replace(/^v/, '').split('.')[0])

function fromNvm() {
  const homes = [process.env.NVM_HOME, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'nvm')]
  for (const home of homes) {
    if (!home || !fs.existsSync(home)) continue
    const versions = fs
      .readdirSync(home)
      .filter((name) => /^v\d+\.\d+\.\d+$/.test(name) && major(name) >= MIN)
      .filter((name) => fs.existsSync(path.join(home, name, 'node.exe')))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    // Берём самую старую из подходящих: на ней проверено
    if (versions.length > 0) return path.join(home, versions[0], 'node.exe')
  }
  return null
}

function findNode() {
  if (major(process.version) >= MIN) return process.execPath
  const fromEnv = process.env.MESSENGER_NODE
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv
  return fromNvm()
}

const node = findNode()
if (node === null) {
  console.error('Не нашёл Node ' + MIN + ' или новее (сейчас ' + process.version + ').')
  console.error('Поставьте его через nvm (nvm install 22) или укажите путь в переменной MESSENGER_NODE.')
  process.exit(3)
}

const [script, ...rest] = process.argv.slice(2)
if (!script) {
  console.error('Какой скрипт запустить? Пример: node scripts/node22.js test/all.js')
  process.exit(3)
}

const result = spawnSync(node, [script, ...rest], { stdio: 'inherit' })
process.exit(result.status === null ? 1 : result.status)
