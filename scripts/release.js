// Выпуск новой версии по сети. Что это и как устроено — core/releases.js и core/updates.js.
//
//   npm run release:key                     один раз: создать ключ выпуска и записать его адрес в package.json
//   npm run release                         собрать версию из package.json для Windows, Linux и Android, выпустить
//                                           и раздавать
//   npm run release -- "Что нового // What's new"   то же, с текстом для людей: по-русски и, после « // »,
//                                           по-английски. Каждый увидит текст на языке своего Kot
//   npm run release -- --no-phone "…"       без Android: телефоны останутся на прежней версии до следующего выпуска
//   npm run release:serve                   только раздавать то, что уже выпущено
//   npm run release:reserve -- E:\           один раз: создать запасной ключ и положить его в эту папку (флешка)
//   npm run release:switch -- E:\kot-reserve.key   ключ выпуска украден или потерян: назначить новый запасным
//
// Ключ и журналы лежат вне проекта, в папке %USERPROFILE%\kot-release (другая — переменная KOT_RELEASE_DIR):
//   release.key       ключ, зашифрованный паролем. Чужой человек с ним и паролем может выпускать версии за вас
//   store/            журналы с выпусками. Потеряется — вернётся по сети от тех, у кого они есть
//   previous.json     что было до замены ключа: по этим адресам ищут раздающего те, кто ещё не обновился
//   release.new.key   новый ключ, пока замена не доведена до конца: команду надо повторить
//
// APK для телефона подписан ещё и своим ключом: scripts/release/apkkey.js. Файл для первой установки остаётся
// в out/android
//
// Запасной ключ версий не выпускает. Он умеет одно, и один раз: назвать новый ключ выпуска. Его место — там,
// где нет основного. С 0.23.0 Kot знает его адрес (reserveKey в package.json) и замене поверит
//
// KOT_RELEASE_BOOTSTRAP — свои узлы DHT «хост:порт,хост:порт» вместо общей сети Holepunch, для проверок
require('../core/guard')
const { spawnSync } = require('child_process')
const crypto = require('hypercore-crypto')
const path = require('path')
const fs = require('fs')
const os = require('os')
const b4a = require('b4a')
const { sealSecret, unsealSecret } = require('../core/passcode')
const { logKey, newer, fits, MAX_NOTES, WINDOWS } = require('../core/releases')
const { Publisher } = require('./release/publisher')
const { ROOT, readPackage, writeField, askPassword, Refusal, refuse } = require('./release/common')
const { findApkKey, openApkKey, usual } = require('./release/apkkey')

const DIR = path.resolve(process.env.KOT_RELEASE_DIR || path.join(os.homedir(), 'kot-release'))
const STORE = path.join(DIR, 'store')
const KEY_FILE = path.join(DIR, 'release.key')
const NEW_KEY_FILE = path.join(DIR, 'release.new.key')
const PREVIOUS_FILE = path.join(DIR, 'previous.json')
const RESERVE_NAME = 'kot-reserve.key'
const BOOTSTRAP = process.env.KOT_RELEASE_BOOTSTRAP ? process.env.KOT_RELEASE_BOOTSTRAP.split(',') : null
const MIN_PASSWORD = 8
const LINUX = 'linux-x64'
const PHONE = 'android-arm64'
const TITLES = { [WINDOWS]: 'Windows', [LINUX]: 'Linux' }
const RECOVER = 60000

const hex = (buf) => b4a.toString(buf, 'hex')

async function newPassword(what) {
  console.log('Придумайте пароль ' + what + ', не короче ' + MIN_PASSWORD + ' знаков. Восстановить забытый пароль нельзя.\n')
  const password = await askPassword('Пароль: ')
  if ([...password].length < MIN_PASSWORD) refuse('Пароль короче ' + MIN_PASSWORD + ' знаков')
  if ((await askPassword('Ещё раз: ')) !== password) refuse('Пароли не совпали')
  return password
}

// Создаёт ключ и кладёт его в новый файл, запертый паролем
async function writeKey(file, password) {
  const seed = crypto.randomBytes(32)
  const pair = crypto.keyPair(seed)
  // Корень диска (флешка) Windows создать не даёт, даже если он уже есть
  const dir = path.dirname(file)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  // flush: файл должен лечь на диск сейчас, флешку могут сразу вынуть
  fs.writeFileSync(file, JSON.stringify({ publicKey: hex(pair.publicKey), sealed: await sealSecret(hex(seed), password) }, null, 2) + '\n', { flag: 'wx', flush: true })
  return pair
}

function readKeyFile(file) {
  try {
    const { publicKey, sealed } = JSON.parse(fs.readFileSync(file, 'utf8'))
    return { publicKey: b4a.from(publicKey, 'hex'), sealed }
  } catch {
    return refuse('Не читается файл ключа ' + file)
  }
}

async function openKey({ publicKey, sealed }, question = 'Пароль ключа выпуска: ') {
  const seed = await unsealSecret(sealed, await askPassword(question))
  if (seed === null) refuse('Неверный пароль')
  const pair = crypto.keyPair(b4a.from(seed, 'hex'))
  if (!b4a.equals(pair.publicKey, publicKey)) refuse('Файл ключа повреждён')
  return pair
}

async function createKey() {
  if (fs.existsSync(KEY_FILE)) refuse('Ключ уже есть: ' + KEY_FILE + '. Второй не нужен: приложения у людей знают только первый')
  if (readPackage().releaseKey) refuse('В package.json уже записан адрес выпусков. Верните файл ключа в ' + KEY_FILE)

  console.log('Ключ выпуска подписывает обновления Kot.')
  const pair = await writeKey(KEY_FILE, await newPassword('к нему'))
  const publisher = await openPublisher(pair.publicKey)
  await publisher.start(pair)
  await publisher.close()
  writeField('releaseKey', hex(logKey(pair.publicKey)))

  console.log('\nГотово. Ключ: ' + KEY_FILE)
  console.log('Скопируйте этот файл в другое место (другой компьютер, диск): без него обновлять Kot по сети будет нельзя.')
  console.log('Адрес выпусков записан в package.json. Он не секрет, его надо закоммитить.')
  console.log('\nНа случай, если ключ украдут или он потеряется, создайте запасной: npm run release:reserve -- E:\\')
}

// Запасной ключ. folder — куда его положить: флешка, которая лежит отдельно от этого компьютера
async function createReserve(folder) {
  const { releaseKey, reserveKey } = readPackage()
  if (!releaseKey) refuse('Сначала нужен ключ выпуска: npm run release:key')
  if (reserveKey) {
    refuse(
      'Запасной ключ уже есть: его адрес записан в package.json (reserveKey).\n' +
        'Если файл потерян, сотрите этот адрес, оставив пустые кавычки, и повторите команду: новый адрес придёт людям с ближайшей версией.'
    )
  }
  if (!folder) refuse('Укажите папку, лучше всего флешку: npm run release:reserve -- E:\\')
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) refuse('Нет такой папки: ' + folder)
  const file = path.join(path.resolve(folder), RESERVE_NAME)
  if (fs.existsSync(file)) refuse('Там уже лежит запасной ключ: ' + file)
  // Нельзя писать — скажем сейчас, а не после того, как человек придумал пароль
  try {
    fs.writeFileSync(file + '.tmp', '')
    fs.rmSync(file + '.tmp')
  } catch (err) {
    refuse('Не получается записать в ' + folder + ' (' + err.code + '). Флешка защищена от записи или переполнена?')
  }

  console.log('Запасной ключ нужен на случай, если основной украдут или он потеряется: он назначит новый. Версий он не выпускает.')
  const pair = await writeKey(file, await newPassword('к запасному ключу, не такой, как у основного'))
  writeField('reserveKey', hex(logKey(pair.publicKey)))

  console.log('\nГотово. Запасной ключ: ' + file)
  console.log('Храните его отдельно от этого компьютера и от основного ключа. Хорошо иметь и вторую копию в другом месте.')
  console.log('Адрес запасного ключа записан в package.json. Он не секрет, его надо закоммитить.')
  console.log('Люди узнают о нём со следующей версией: до неё замене ключа их Kot не поверит.')
}

const readPrevious = () => (fs.existsSync(PREVIOUS_FILE) ? JSON.parse(fs.readFileSync(PREVIOUS_FILE, 'utf8')) : [])

// Назначает новый ключ выпуска запасным. Что уже сделано, видно по файлам: прервалось — команду повторяют
async function switchKey(file) {
  if (!file) refuse('Укажите файл запасного ключа: npm run release:switch -- E:\\' + RESERVE_NAME)
  const { releaseKey, reserveKey } = readPackage()
  if (!reserveKey) refuse('В package.json нет адреса запасного ключа (reserveKey): заменить ключ нечем')
  if (!fs.existsSync(file)) refuse('Нет файла ' + file)
  const reserve = readKeyFile(file)
  if (hex(logKey(reserve.publicKey)) !== reserveKey) refuse('Этот запасной ключ не от этого приложения: в package.json записан другой адрес (reserveKey)')

  console.log('Все Kot начиная с 0.23.0 перестанут верить прежнему ключу выпуска и начнут верить новому. Отменить это нельзя.')
  console.log('Запасной ключ на этом кончится: после замены понадобится новый.\n')
  const reservePair = await openKey(reserve, 'Пароль запасного ключа: ')
  let pair
  if (fs.existsSync(NEW_KEY_FILE)) {
    console.log('В прошлый раз замена не дошла до конца, продолжаю.')
    pair = await openKey(readKeyFile(NEW_KEY_FILE), 'Пароль нового ключа выпуска: ')
  } else pair = await writeKey(NEW_KEY_FILE, await newPassword('к новому ключу выпуска'))

  // Сначала новый ключ лежит на диске, потом начат его журнал, и только потом о нём говорит запасной
  const address = hex(logKey(pair.publicKey))
  const publisher = await openPublisher(pair.publicKey)
  try {
    if (publisher.log.length === 0) await publisher.start(pair)
    await publisher.appoint(reservePair, address)
  } finally {
    await publisher.close()
  }
  const previous = readPrevious()
  if (!previous.some(({ log }) => log === releaseKey)) previous.push({ log: releaseKey, reserve: hex(reserve.publicKey) })
  fs.writeFileSync(PREVIOUS_FILE, JSON.stringify(previous, null, 2) + '\n')
  if (fs.existsSync(KEY_FILE)) fs.renameSync(KEY_FILE, path.join(DIR, 'release.old-' + Date.now() + '.key'))
  fs.renameSync(NEW_KEY_FILE, KEY_FILE)
  writeField('releaseKey', address)
  writeField('reserveKey', '')

  console.log('\nГотово. Новый ключ выпуска: ' + KEY_FILE + '. Скопируйте его в другое место.')
  console.log('Адреса в package.json изменились, их надо закоммитить. Дальше по порядку:')
  console.log('  1. npm run release:reserve -- E:\\   новый запасной ключ (файл прежнего уберите: он больше не нужен)')
  console.log('  2. поднять версию и npm run release   с ней люди получат оба новых адреса')
  console.log('Пока раздача открыта, о замене узнают все, кто в сети, даже если новой версии ещё нет: npm run release:serve')
}

function readKey() {
  if (fs.existsSync(NEW_KEY_FILE)) refuse('Замена ключа не доведена до конца: повторите npm run release:switch')
  if (!fs.existsSync(KEY_FILE)) refuse('Нет файла ' + KEY_FILE + '. Создать ключ: npm run release:key')
  const key = readKeyFile(KEY_FILE)
  if (hex(logKey(key.publicKey)) !== readPackage().releaseKey) refuse('Ключ не от этого приложения: в package.json записан другой адрес выпусков (releaseKey)')
  return key
}

async function openPublisher(publicKey) {
  const publisher = new Publisher({ dir: STORE, publicKey, bootstrap: BOOTSTRAP, old: readPrevious() })
  await publisher.open()
  return publisher
}

// Журнал пуст, хотя ключ уже есть: папка store потеряна. Пробуем взять его у тех, кто его видел
async function ensureLog(publisher) {
  if (publisher.log.length > 0) return
  console.log('Журнал выпусков на этом компьютере пуст. Ищу его в сети, до минуты…')
  await publisher.serve()
  if (!(await publisher.recover(RECOVER))) {
    refuse('Журнала ни у кого в сети нет. Нужен компьютер с включённым Kot, который уже видел выпуски, или копия папки ' + STORE)
  }
  console.log('Журнал восстановлен, записей: ' + publisher.log.length)
}

async function serve(publisher) {
  const last = await publisher.last()
  if (last === null && readPrevious().length === 0) refuse('Ещё ничего не выпущено: npm run release')
  if (publisher.swarm === null) await publisher.serve({ onpeers: (count) => console.log(new Date().toLocaleTimeString() + '  на связи: ' + count) })
  if (last === null) console.log('\nВерсий от нового ключа ещё нет. Раздаю известие о замене ключа: пока это окно открыто, его получают все, кто в сети.')
  else console.log('\nРаздаю версию ' + last.version + '. Пока это окно открыто, её получают все, кто в сети.')
  console.log('Уже открытый Kot проверяет раз в 10–12 минут, а только что запущенный — сразу. Закончить: Ctrl+C.')
  const stop = async () => {
    await publisher.close().catch(() => {})
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

// Kot, открытый прямо из out, не даёт положить на его место новый. Узнать об этом лучше сразу, а не после сборки APK
function ensureClosed(pkg) {
  const folder = path.join('out', pkg.productName + '-win32-x64')
  try {
    // Запущенную программу Windows на запись не открывает. Сам файл от этого не меняется
    fs.closeSync(fs.openSync(path.join(ROOT, folder, pkg.productName + '.exe'), 'r+'))
  } catch (err) {
    if (err.code !== 'ENOENT') refuse('Открыт Kot из папки ' + folder + ', и собрать новый на его место нельзя.\nЗакройте его: правой кнопкой по манулу у часов → «Выйти». Потом повторите выпуск')
  }
}

// Собирает версию для одной системы. base — самый ранний Electron, в котором этот код там работает
function build(pkg, script, system) {
  const built = spawnSync('npm run ' + script, { cwd: ROOT, shell: true, stdio: ['ignore', 'ignore', 'inherit'] })
  if (built.status !== 0) refuse('Сборка не удалась. Подробности: npm run ' + script)
  const shell = path.join(ROOT, 'out', pkg.productName + '-' + system + '-x64')
  const electron = fs.readFileSync(path.join(shell, 'version'), 'utf8').trim()
  const base = (pkg.electronBase || {})[system] || electron
  if (electron !== base && newer(base, electron)) refuse('В package.json electronBase.' + system + ' ' + base + ' новее, чем Electron сборки, ' + electron)
  return { code: path.join(shell, 'resources', 'kot'), electron, base, shell }
}

// Собирает APK (scripts/android.js). Пароль уходит ему на вход: в командной строке его видели бы все программы
function buildApk(pkg, password) {
  const built = spawnSync('npm run apk', { cwd: ROOT, shell: true, input: password + '\n', stdio: ['pipe', 'ignore', 'inherit'] })
  if (built.status !== 0) refuse('Сборка для Android не удалась. Подробности: npm run apk')
  return path.join(ROOT, 'out', 'android', 'Kot-' + pkg.version + '.apk')
}

// Пароль ключа APK. null — телефон в этот выпуск не войдёт
async function phonePassword(phone) {
  const file = phone ? findApkKey() : null
  if (file !== null) return openApkKey(file)
  console.log((phone ? 'Ключа APK нет (' + usual() + ')' : 'Выпуск без Android') + ': телефоны останутся на прежней версии.')
  return null
}

const inMb = (bytes) => Math.max(1, Math.round(bytes / (1024 * 1024))) + ' МБ'

// «Что нового // What's new»: два текста одной строкой. Слова без кавычек npm передаёт по одному, поэтому граница
// между языками стоит в самом тексте, а не в порядке слов команды
function twoTexts(line) {
  const [notes, ...rest] = line.split(/\s+\/\/\s+/)
  return { notes: notes.trim(), notesEn: rest.join(' // ').trim() }
}

async function release(line, phone) {
  const { notes, notesEn } = twoTexts(line)
  const key = readKey()
  const pkg = readPackage()
  ensureClosed(pkg)
  if (!pkg.reserveKey) {
    console.log('Запасного ключа нет: если основной украдут или он потеряется, по сети Kot больше не обновить.')
    console.log('Создать: npm run release:reserve -- E:\\ (флешка). Прервать этот выпуск: Ctrl+C.\n')
  }
  if (Math.max(notes.length, notesEn.length) > MAX_NOTES) refuse('«Что нового» длиннее ' + MAX_NOTES + ' знаков')
  if (notes !== '' && notesEn === '') {
    console.log('Английского текста нет: у кого Kot по-английски, увидит русский.')
    console.log('Добавить: npm run release -- "Что нового // What\'s new". Прервать этот выпуск: Ctrl+C.\n')
  }
  const pair = await openKey(key)
  const password = await phonePassword(phone)
  const publisher = await openPublisher(key.publicKey)
  try {
    await ensureLog(publisher)
    const last = await publisher.last()
    if (last !== null && !newer(pkg.version, last.version)) {
      refuse('Уже выпущена версия ' + last.version + ', а в package.json стоит ' + pkg.version + '.\nПоднять версию: npm version patch --no-git-tag-version')
    }

    if (password !== null) console.log('\nСобираю версию ' + pkg.version + ' для Android: это несколько минут…')
    const apks = password === null ? {} : { [PHONE]: buildApk(pkg, password) }
    console.log('\nСобираю версию ' + pkg.version + ' для Windows и Linux…')
    const windows = build(pkg, 'package', 'win32')
    const linux = build(pkg, 'package:linux', 'linux')
    for (const [platform, { electron, base }] of [[WINDOWS, windows], [LINUX, linux]]) {
      const had = await publisher.last(platform)
      if (electron !== base && (had === null || had.shell === null || had.shell.version !== electron)) console.log('Укладываю Electron ' + electron + ' (' + TITLES[platform] + ') для тех, у кого он прежний: это несколько минут…')
    }

    const result = await publisher.publish({ ...windows, others: { [LINUX]: linux }, apks, notes, notesEn, keyPair: pair })
    console.log('Выпущена версия ' + result.version + ' для Windows и Linux: файлов ' + result.total + ', из них новых или изменённых ' + result.added.files + ' (' + Math.ceil(result.added.bytes / 1024) + ' КБ)')
    for (const [platform, shell] of Object.entries(result.shells)) {
      if (shell !== null && shell.bytes > 0) console.log('С ней придёт Electron ' + shell.version + ' (' + TITLES[platform] + '): ' + Math.round(shell.bytes / (1024 * 1024)) + ' МБ тем, у кого он прежний')
    }
    if (password !== null) {
      console.log('Для Android: телефоны, где стоит прежняя версия, скачают около ' + inMb(result.phone.bytes) + ', остальное у них уже есть')
      console.log('Файл для первой установки: ' + path.relative(ROOT, apks[PHONE]))
    }
    // Версия не подойдёт тем, кто остался на прошлой, если код больше не работает в их Electron
    if (last !== null && !fits(await publisher.last(), last.electron)) {
      console.log('\nВНИМАНИЕ: этот код не работает в Electron ' + last.electron + '. Kot до 0.23.0 такую версию не поставит и попросит скачать сборку целиком.')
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
  // Путь с пробелами и «\» на конце npm передаёт с лишней кавычкой: «E:\мои ключи"»
  const where = rest.join(' ').trim().replace(/"$/, '')
  if (command === 'reserve') return createReserve(where)
  if (command === 'switch') return switchKey(where)
  if (command === 'serve') {
    const publisher = await openPublisher(readKey().publicKey)
    await ensureLog(publisher)
    return serve(publisher)
  }
  if (command === 'publish') return release(rest.filter((word) => word !== '--no-phone').join(' ').trim(), !rest.includes('--no-phone'))
  refuse('Команды: npm run release:key, npm run release, npm run release:serve, npm run release:reserve, npm run release:switch')
}

main().then(
  () => {
    if (['key', 'reserve', 'switch'].includes(process.argv[2])) process.exit(0)
  },
  (err) => {
    console.error('\n' + (err instanceof Refusal ? err.message : err.stack))
    process.exit(1)
  }
)
