// Выпуск новой версии по сети. Что это и как устроено — core/releases.js и core/updates.js.
//
//   npm run release:key                     один раз: создать ключ выпуска и записать его адрес в package.json
//   npm run release                         собрать версию из package.json, выпустить и раздавать
//   npm run release -- "Что нового"         то же, с текстом для людей
//   npm run release:serve                   только раздавать то, что уже выпущено
//
// Ключ и журналы лежат вне проекта, в папке %USERPROFILE%\kot-release (другая — переменная KOT_RELEASE_DIR):
//   release.key   ключ, зашифрованный паролем. Его копию надо хранить отдельно: без него обновлять
//                 приложение по сети больше нельзя, а чужой человек с ним и паролем может это делать за вас
//   store/        журналы с выпусками. Потеряется — вернётся по сети от тех, у кого они есть
//
// KOT_RELEASE_BOOTSTRAP — свои узлы DHT «хост:порт,хост:порт» вместо общей сети Holepunch, для проверок
require('../core/guard')
const { spawnSync } = require('child_process')
const crypto = require('hypercore-crypto')
const readline = require('readline')
const { Writable } = require('stream')
const path = require('path')
const fs = require('fs')
const os = require('os')
const b4a = require('b4a')
const { sealSecret, unsealSecret } = require('../core/passcode')
const { logKey, newer } = require('../core/releases')
const { Publisher } = require('./release/publisher')

const ROOT = path.join(__dirname, '..')
const PACKAGE = path.join(ROOT, 'package.json')
const DIR = path.resolve(process.env.KOT_RELEASE_DIR || path.join(os.homedir(), 'kot-release'))
const KEY_FILE = path.join(DIR, 'release.key')
const BOOTSTRAP = process.env.KOT_RELEASE_BOOTSTRAP ? process.env.KOT_RELEASE_BOOTSTRAP.split(',') : null
const MIN_PASSWORD = 8
const RECOVER = 60000

const readPackage = () => JSON.parse(fs.readFileSync(PACKAGE, 'utf8'))
const hex = (buf) => b4a.toString(buf, 'hex')

class Refusal extends Error {}
const refuse = (text) => {
  throw new Refusal(text)
}

// Пароль набирают в терминале, на экране он не появляется. Не из терминала — строкой на входе
let piped = null
function askPassword(question) {
  process.stdout.write(question)
  if (!process.stdin.isTTY) {
    if (piped === null) piped = fs.readFileSync(0, 'utf8').split(/\r?\n/)
    process.stdout.write('\n')
    return Promise.resolve(piped.shift() || '')
  }
  return new Promise((resolve) => {
    // Всё, что readline хочет нарисовать в ответ на нажатия, уходит в никуда
    const nowhere = new Writable({ write: (chunk, encoding, done) => done() })
    const input = readline.createInterface({ input: process.stdin, output: nowhere, terminal: true })
    input.question('', (answer) => {
      input.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

async function createKey() {
  if (fs.existsSync(KEY_FILE)) refuse('Ключ уже есть: ' + KEY_FILE + '. Второй не нужен: приложения у людей знают только первый')
  const { releaseKey } = readPackage()
  if (releaseKey) refuse('В package.json уже записан адрес выпусков. Верните файл ключа в ' + KEY_FILE)

  console.log('Ключ выпуска подписывает обновления Kot. Придумайте пароль к нему, не короче ' + MIN_PASSWORD + ' знаков.')
  console.log('Восстановить забытый пароль нельзя.\n')
  const password = await askPassword('Пароль: ')
  if ([...password].length < MIN_PASSWORD) refuse('Пароль короче ' + MIN_PASSWORD + ' знаков')
  if ((await askPassword('Ещё раз: ')) !== password) refuse('Пароли не совпали')

  const seed = crypto.randomBytes(32)
  const pair = crypto.keyPair(seed)
  fs.mkdirSync(DIR, { recursive: true })
  const publisher = new Publisher({ dir: path.join(DIR, 'store'), publicKey: pair.publicKey })
  await publisher.open()
  await publisher.start(pair)
  await publisher.close()
  fs.writeFileSync(KEY_FILE, JSON.stringify({ publicKey: hex(pair.publicKey), sealed: await sealSecret(hex(seed), password) }, null, 2) + '\n', { flag: 'wx' })

  const text = fs.readFileSync(PACKAGE, 'utf8')
  fs.writeFileSync(PACKAGE, text.replace(/"releaseKey": ""/, '"releaseKey": "' + hex(logKey(pair.publicKey)) + '"'))
  if (readPackage().releaseKey !== hex(logKey(pair.publicKey))) refuse('Не получилось записать releaseKey в package.json: впишите сами ' + hex(logKey(pair.publicKey)))

  console.log('\nГотово. Ключ: ' + KEY_FILE)
  console.log('Скопируйте этот файл в другое место (флешка, другой компьютер): без него обновлять Kot по сети будет нельзя.')
  console.log('Адрес выпусков записан в package.json. Он не секрет, его надо закоммитить.')
}

function readKey() {
  if (!fs.existsSync(KEY_FILE)) refuse('Нет файла ' + KEY_FILE + '. Создать ключ: npm run release:key')
  const data = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'))
  const publicKey = b4a.from(data.publicKey, 'hex')
  if (hex(logKey(publicKey)) !== readPackage().releaseKey) refuse('Ключ не от этого приложения: в package.json записан другой адрес выпусков (releaseKey)')
  return { publicKey, sealed: data.sealed }
}

async function openKey({ publicKey, sealed }) {
  const seed = await unsealSecret(sealed, await askPassword('Пароль ключа выпуска: '))
  if (seed === null) refuse('Неверный пароль')
  const pair = crypto.keyPair(b4a.from(seed, 'hex'))
  if (!b4a.equals(pair.publicKey, publicKey)) refuse('Файл ключа повреждён')
  return pair
}

async function openPublisher(publicKey) {
  const publisher = new Publisher({ dir: path.join(DIR, 'store'), publicKey, bootstrap: BOOTSTRAP })
  await publisher.open()
  return publisher
}

// Журнал пуст, хотя ключ уже есть: папка store потеряна. Пробуем взять его у тех, кто его видел
async function ensureLog(publisher) {
  if (publisher.log.length > 0) return
  console.log('Журнал выпусков на этом компьютере пуст. Ищу его в сети, до минуты…')
  await publisher.serve()
  if (!(await publisher.recover(RECOVER))) {
    refuse('Журнала ни у кого в сети нет. Нужен компьютер с включённым Kot, который уже видел выпуски, или копия папки ' + path.join(DIR, 'store'))
  }
  console.log('Журнал восстановлен, записей: ' + publisher.log.length)
}

async function serve(publisher) {
  const last = await publisher.last()
  if (last === null) refuse('Ещё ничего не выпущено: npm run release')
  if (publisher.swarm === null) await publisher.serve({ onpeers: (count) => console.log(new Date().toLocaleTimeString() + '  на связи: ' + count) })
  console.log('\nРаздаю версию ' + last.version + '. Пока это окно открыто, её получают все, кто в сети.')
  console.log('Уже открытый Kot проверяет раз в 10–12 минут, а только что запущенный — сразу. Закончить: Ctrl+C.')
  const stop = async () => {
    await publisher.close().catch(() => {})
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

async function release(notes) {
  const key = readKey()
  const pkg = readPackage()
  const pair = await openKey(key)
  const publisher = await openPublisher(key.publicKey)
  try {
    await ensureLog(publisher)
    const last = await publisher.last()
    if (last !== null && !newer(pkg.version, last.version)) {
      refuse('Уже выпущена версия ' + last.version + ', а в package.json стоит ' + pkg.version + '.\nПоднять версию: npm version patch --no-git-tag-version')
    }

    console.log('\nСобираю версию ' + pkg.version + '…')
    const built = spawnSync('npm run package', { cwd: ROOT, shell: true, stdio: ['ignore', 'ignore', 'inherit'] })
    if (built.status !== 0) refuse('Сборка не удалась. Подробности: npm run package')
    const out = path.join(ROOT, 'out', pkg.productName + '-win32-x64')
    const electron = fs.readFileSync(path.join(out, 'version'), 'utf8').trim()

    const result = await publisher.publish({ code: path.join(out, 'resources', 'kot'), electron, notes, keyPair: pair })
    console.log('Выпущена версия ' + result.version + ': файлов ' + result.total + ', из них новых или изменённых ' + result.added.files + ' (' + Math.ceil(result.added.bytes / 1024) + ' КБ)')
    if (last !== null && last.electron !== electron) {
      console.log('\nВНИМАНИЕ: сменился Electron (' + last.electron + ' → ' + electron + '). Такая версия сама не встанет: Kot попросит людей скачать сборку целиком.')
    }
    await serve(publisher)
  } catch (err) {
    await publisher.close().catch(() => {})
    throw err
  }
}

async function main() {
  const [command = '', ...rest] = process.argv.slice(2)
  if (command === 'key') return createKey()
  if (command === 'serve') {
    const publisher = await openPublisher(readKey().publicKey)
    await ensureLog(publisher)
    return serve(publisher)
  }
  if (command === 'publish') return release(rest.join(' ').trim())
  refuse('Команды: npm run release:key, npm run release, npm run release:serve')
}

main().then(
  () => {
    if (process.argv[2] === 'key') process.exit(0)
  },
  (err) => {
    console.error('\n' + (err instanceof Refusal ? err.message : err.stack))
    process.exit(1)
  }
)
