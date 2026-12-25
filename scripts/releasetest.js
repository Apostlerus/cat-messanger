// Проверка команд выпуска (scripts/release.js): ключ, запасной ключ, замена ключа, раздача.
//
//   npm run releasetest
//
// Команды меняют package.json, поэтому работают в копии проекта: .data/releasetest. Ключи и пароли там
// проверочные, сеть — местные узлы DHT. Настоящих ключей и package.json проекта проверка не трогает.
// Сборку заменяет заглушка: настоящую делает npm run updatetest. Ключ APK создаёт и открывает настоящий keytool,
// а домашняя папка у команд своя: до ключа выпускающего проверке не добраться.
const { spawn, spawnSync } = require('child_process')
const createTestnet = require('hyperdht/testnet')
const path = require('path')
const fs = require('fs')
const { createReport, sleep } = require('../test/helpers')
const { createSecret } = require('../core/identity')
const Messenger = require('../core/messenger')
const { KEYTOOL, ALIAS } = require('./release/apkkey')
const { zip } = require('../test/apk')

const ROOT = path.join(__dirname, '..')
const DIR = path.join(ROOT, '.data', 'releasetest')
const COPY = path.join(DIR, 'kot')
const KEYS = path.join(DIR, 'keys')
const FLASH = path.join(DIR, 'flash')
const RESERVE = path.join(FLASH, 'kot-reserve.key')
const MAIN = 'первый пароль'
const SPARE = 'запасной пароль'
const HEIR = 'второй пароль'
const HOME = path.join(DIR, 'home')
const APK_KEY = path.join(DIR, 'проверочный.jks')
const APK_PASSWORD = 'apk-password-1'
const PHONE = 'android-arm64'

const readPackage = () => JSON.parse(fs.readFileSync(path.join(COPY, 'package.json'), 'utf8'))
const writePackage = (change) => fs.writeFileSync(path.join(COPY, 'package.json'), JSON.stringify({ ...readPackage(), ...change }, null, 2))
const keyFiles = () => fs.readdirSync(KEYS).sort().join()

async function until(test, timeout = 30000) {
  for (const started = Date.now(); Date.now() - started < timeout; await sleep(100)) if (await test()) return true
  return false
}

// Вместо npm run package и package:linux: папка сборки из двух файлов Electron и крошечного кода. Вместо npm run apk —
// заготовленный файл; какой пароль ей передали, сборка записывает
const STUB = `
const fs = require('fs')
const pkg = require('./package.json')
const system = process.argv[2]
if (system === 'android') {
  fs.mkdirSync('out/android', { recursive: true })
  fs.appendFileSync('apk-passwords', fs.readFileSync(0, 'utf8'))
  fs.copyFileSync('next.apk', 'out/android/Kot-' + pkg.version + '.apk')
  process.exit(0)
}
const out = 'out/' + pkg.productName + '-' + system + '-x64'
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out + '/resources/kot', { recursive: true })
fs.writeFileSync(out + '/version', process.env.STUB_ELECTRON)
fs.writeFileSync(out + '/' + (system === 'win32' ? 'Kot.exe' : 'Kot'), 'Electron ' + process.env.STUB_ELECTRON)
fs.writeFileSync(out + '/resources/kot/' + system + '.node', system)
fs.copyFileSync('package.json', out + '/resources/kot/package.json')
`

// «Флешка» здесь — папка, а у настоящей файл ложится в корень диска. Корень Windows создать не даёт, даже когда
// он уже есть: EPERM. Ведём себя с папкой так же
const DRIVE_ROOT = `
const fs = require('fs')
const mkdir = fs.mkdirSync
fs.mkdirSync = (dir, ...rest) => {
  if (dir === ${JSON.stringify(FLASH)}) throw Object.assign(new Error('EPERM: operation not permitted, mkdir'), { code: 'EPERM' })
  return mkdir(dir, ...rest)
}
`

async function main() {
  const report = createReport('Команды выпуска')
  fs.rmSync(DIR, { recursive: true, force: true })
  for (const dir of [COPY, FLASH, HOME]) fs.mkdirSync(dir, { recursive: true })
  for (const name of ['core', 'scripts']) fs.cpSync(path.join(ROOT, name), path.join(COPY, name), { recursive: true })
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(COPY, 'node_modules'), 'junction')
  fs.writeFileSync(path.join(COPY, 'stub.js'), STUB)
  fs.writeFileSync(path.join(COPY, 'root.js'), DRIVE_ROOT)
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(COPY, 'package.json'))
  writePackage({ version: '1.0.0', releaseKey: '', reserveKey: '', apkCert: '', electronBase: { win32: '45.0.0', linux: '45.0.0' }, scripts: { package: 'node stub.js win32', 'package:linux': 'node stub.js linux', apk: 'node stub.js android' } })

  const testnet = await createTestnet(3)
  const bootstrap = testnet.bootstrap.map(({ host, port }) => host + ':' + port).join()
  const running = new Set()
  // Запускает команду; answers — что человек наберёт на вопросы о паролях
  let apkKey
  const start = (args, answers = [], electron = '45.0.0') => {
    const env = { ...process.env, USERPROFILE: HOME, KOT_APK_KEY: apkKey || '', KOT_RELEASE_DIR: KEYS, KOT_RELEASE_BOOTSTRAP: bootstrap, STUB_ELECTRON: electron, NODE_OPTIONS: '--require ./root.js' }
    const child = spawn(process.execPath, [path.join(COPY, 'scripts', 'release.js'), ...args], { cwd: COPY, env, windowsHide: true })
    const run = { child, text: '', code: null }
    running.add(child)
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (run.text += data.toString('utf8')))
    run.exited = new Promise((resolve) => child.once('exit', (code) => resolve((run.code = code === null ? -1 : code))))
    run.exited.then(() => running.delete(child))
    child.stdin.end(answers.join('\n') + '\n')
    return run
  }
  const command = async (args, answers, electron) => {
    const run = start(args, answers, electron)
    await run.exited
    return run
  }
  const stop = async (run) => {
    run.child.kill()
    await run.exited
  }
  const says = (run, pattern) => until(() => pattern.test(run.text) || run.code !== null).then(() => pattern.test(run.text))
  const tail = (run) => run.text.trim().split('\n').slice(-1)[0]

  // Kot на чужом компьютере: собран с теми адресами, какие были в package.json в тот день
  const apps = []
  const install = async (name, platform = 'win32-x64', own = {}) => {
    const pkg = readPackage()
    const root = path.join(DIR, name)
    fs.mkdirSync(path.join(root, 'kot'), { recursive: true })
    fs.writeFileSync(path.join(root, 'kot', 'package.json'), JSON.stringify(pkg))
    const update = { key: pkg.releaseKey, reserve: pkg.reserveKey || null, root, version: pkg.version, electron: '45.0.0', platform, unpack: require('../worker/shell').unpack, probe: async () => true, ...own }
    const app = new Messenger({ storage: path.join(root, 'data'), secret: await createSecret(), bootstrap: testnet.bootstrap, deviceName: name, update })
    await app.ready()
    apps.push(app)
    return app
  }
  // Уже открытый Kot ищет раздающего раз в 10–12 минут. Здесь он делает это сразу
  const ready = async (app, version) => {
    await app.updates.discovery.refresh()
    return until(() => app.updates.state().state === 'ready' && app.updates.state().version === version)
  }

  try {
    report.step('1. Ключ выпуска и запасной ключ')
    let run = await command(['reserve', FLASH], [SPARE, SPARE])
    report.check('без ключа выпуска запасной не создать', run.code === 1 && !fs.existsSync(RESERVE), tail(run))
    run = await command(['key'], [MAIN, MAIN])
    const first = readPackage().releaseKey
    report.check('ключ создан, адрес записан, напомнили о запасном', run.code === 0 && /^[0-9a-f]{64}$/.test(first) && keyFiles() === 'release.key,store' && /release:reserve/.test(run.text), keyFiles())
    run = await command(['reserve'], [SPARE, SPARE])
    report.check('папку для запасного надо назвать', run.code === 1 && /Укажите папку/.test(run.text), tail(run))
    // Занятое имя временного файла — как защита от записи
    fs.mkdirSync(RESERVE + '.tmp')
    run = await command(['reserve', FLASH], [SPARE, SPARE])
    report.check('писать нельзя: сказано об этом, до пароля дело не дошло', run.code === 1 && /Не получается записать/.test(run.text) && !/Придумайте пароль/.test(run.text) && !fs.existsSync(RESERVE), tail(run))
    fs.rmdirSync(RESERVE + '.tmp')
    run = await command(['reserve', FLASH], [SPARE, 'не тот пароль'])
    report.check('пароли не совпали: файла нет, package.json прежний', run.code === 1 && !fs.existsSync(RESERVE) && readPackage().reserveKey === '', tail(run))
    run = await command(['reserve', FLASH], [SPARE, SPARE])
    const reserveKey = readPackage().reserveKey
    report.check('запасной ключ лежит на «флешке», адрес записан, основной не тронут', run.code === 0 && fs.existsSync(RESERVE) && /^[0-9a-f]{64}$/.test(reserveKey) && readPackage().releaseKey === first && keyFiles() === 'release.key,store')
    const saved = JSON.parse(fs.readFileSync(RESERVE, 'utf8'))
    report.check('в файле только открытый ключ и запертый паролем секрет', Object.keys(saved).join() === 'publicKey,sealed' && !JSON.stringify(saved).includes(SPARE))
    run = await command(['reserve', DIR], [SPARE, SPARE])
    report.check('второй запасной не создаётся', run.code === 1 && /уже есть/.test(run.text) && readPackage().reserveKey === reserveKey)

    report.step('2. Выпуск с новым Electron')
    const user = await install('user')
    const penguin = await install('penguin', 'linux-x64')
    writePackage({ version: '1.1.0' })
    // Kot, открытый прямо из out: вместо него работает копия Node под его именем
    const opened = path.join(COPY, 'out', readPackage().productName + '-win32-x64', readPackage().productName + '.exe')
    fs.mkdirSync(path.dirname(opened), { recursive: true })
    fs.copyFileSync(process.execPath, opened)
    const kot = spawn(opened, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true, stdio: 'ignore' })
    await sleep(500)
    const busy = await command(['publish'], [MAIN], '46.0.0')
    report.check('Kot открыт из out: выпуск говорит об этом сразу, до пароля и сборки', busy.code === 1 && /Открыт Kot из папки/.test(busy.text) && !/Собираю/.test(busy.text), tail(busy))
    const closed = new Promise((resolve) => kot.once('exit', resolve))
    kot.kill()
    await closed
    fs.rmSync(opened, { force: true, maxRetries: 10, retryDelay: 100 })

    let serving = start(['publish', 'Новый', 'Electron'], [MAIN], '46.0.0')
    report.check('версия выпущена вместе с Electron и раздаётся', (await says(serving, /Раздаю версию 1\.1\.0/)) && /Укладываю Electron 46\.0\.0 \(Windows\)/.test(serving.text) && /Укладываю Electron 46\.0\.0 \(Linux\)/.test(serving.text) && !/ВНИМАНИЕ|Запасного ключа нет/.test(serving.text), tail(serving))
    report.check('ключа APK нет: выпуск идёт без телефона и говорит об этом', /Ключа APK нет .*телефоны останутся на прежней версии/.test(serving.text) && !/Пароль ключа APK/.test(serving.text) && !fs.existsSync(path.join(COPY, 'apk-passwords')))
    report.check('Kot у человека получил и код, и Electron', (await ready(user, '1.1.0')) && fs.readFileSync(path.join(DIR, 'user', 'shell.next', 'version'), 'utf8') === '46.0.0')
    const own = (name) => [...fs.readdirSync(path.join(DIR, name, 'kot.next')), ...fs.readdirSync(path.join(DIR, name, 'shell.next'))].sort().join()
    report.check('Kot в Linux получил свою сборку той же версии', (await ready(penguin, '1.1.0')) && own('penguin') === 'Kot,linux.node,package.json,version' && own('user') === 'Kot.exe,package.json,version,win32.node', own('penguin'))
    await stop(serving)

    // Окно раздачи закрыли случайно: команда оборвалась на полуслове (stop убивает её, не спрашивая). Выпускать заново
    // не нужно, раздачу продолжает отдельная команда. Этот Kot во время выпуска был выключен
    writePackage({ version: '1.0.0' })
    const late = await install('late')
    writePackage({ version: '1.1.0' })
    serving = start(['serve'])
    report.check('окно раздачи закрыли: release:serve раздаёт ту же версию дальше и пароля не просит', (await says(serving, /Раздаю версию 1\.1\.0/)) && !/Пароль/i.test(serving.text), tail(serving))
    report.check('и её получает Kot, который не успел', await ready(late, '1.1.0'))
    await stop(serving)

    report.step('3. Основной ключ украден: замена')
    run = await command(['switch', path.join(DIR, 'нет.key')], [SPARE])
    report.check('без файла запасного ключа замены нет', run.code === 1 && readPackage().releaseKey === first, tail(run))
    run = await command(['switch', path.join(KEYS, 'release.key')], [MAIN, HEIR, HEIR])
    report.check('украденным основным ключом заменить нельзя', run.code === 1 && /не от этого приложения/.test(run.text) && readPackage().releaseKey === first, tail(run))
    run = await command(['switch', RESERVE], ['не тот пароль', HEIR, HEIR])
    report.check('и запасным с неверным паролем тоже', run.code === 1 && /Неверный пароль/.test(run.text) && keyFiles() === 'release.key,store', tail(run))

    // Свет погас посередине: новый ключ уже на диске, а адреса ещё прежние
    const before = fs.readFileSync(path.join(COPY, 'package.json'), 'utf8')
    run = await command(['switch', RESERVE], [SPARE, HEIR, HEIR])
    const second = readPackage().releaseKey
    report.check('новый ключ назначен, адреса записаны, прежний ключ отложен', run.code === 0 && second !== first && /^[0-9a-f]{64}$/.test(second) && readPackage().reserveKey === '' && /^previous\.json,release\.key,release\.old-\d+\.key,store$/.test(keyFiles()), keyFiles())
    fs.writeFileSync(path.join(COPY, 'package.json'), before)
    fs.renameSync(path.join(KEYS, 'release.key'), path.join(KEYS, 'release.new.key'))
    run = await command(['serve'])
    report.check('замена прервалась: раздавать нечем, сказано повторить', run.code === 1 && /повторите npm run release:switch/.test(run.text), tail(run))
    run = await command(['switch', RESERVE], [SPARE, HEIR])
    report.check('повтор доводит её до конца с тем же ключом', run.code === 0 && readPackage().releaseKey === second && readPackage().reserveKey === '' && JSON.parse(fs.readFileSync(path.join(KEYS, 'previous.json'), 'utf8')).length === 1 && keyFiles().includes('release.key,'), keyFiles())

    report.step('4. Люди узнают о замене')
    serving = start(['serve'])
    report.check('версий от нового ключа ещё нет, раздаётся известие', await says(serving, /Раздаю известие о замене/), tail(serving))
    const switched = async (app) => {
      await app.updates.discovery.refresh()
      return until(() => app.updates.log !== null && app.updates.log.key !== null && app.updates.log.key.toString('hex') === second)
    }
    report.check('Kot со старым ключом узнал новый, а собранное прежним выбросил', (await switched(user)) && (await until(() => !fs.existsSync(path.join(DIR, 'user', 'kot.next')) && !fs.existsSync(path.join(DIR, 'user', 'shell.next')))))
    await stop(serving)
    run = await command(['reserve', DIR], [SPARE, SPARE])
    report.check('создан новый запасной ключ', run.code === 0 && readPackage().reserveKey !== '' && readPackage().reserveKey !== reserveKey)
    writePackage({ version: '1.2.0' })
    serving = start(['publish'], [HEIR], '46.0.0')
    report.check('версия, подписанная новым ключом, выпущена', await says(serving, /Раздаю версию 1\.2\.0/), tail(serving))
    report.check('и дошла', await ready(user, '1.2.0'), JSON.stringify(user.updates.state()))
    const arrived = JSON.parse(fs.readFileSync(path.join(DIR, 'user', 'kot.next', 'package.json'), 'utf8'))
    report.check('в ней оба новых адреса', arrived.releaseKey === second && arrived.reserveKey === readPackage().reserveKey)
    await stop(serving)

    report.step('5. Вместе с телефоном')
    const newKey = (file) => spawnSync(KEYTOOL, ['-genkeypair', '-keystore', file, '-storetype', 'PKCS12', '-alias', ALIAS, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '30', '-dname', 'CN=Test', '-storepass', APK_PASSWORD]).status === 0
    const other = path.join(DIR, 'другой.jks')
    if (![APK_KEY, other].every(newKey)) throw new Error('keytool не создал проверочный ключ')
    const engine = require('crypto').randomBytes(300000)
    const apk = (file, code) => fs.writeFileSync(file, zip({ 'classes.dex': require('crypto').randomBytes(code), 'lib/arm64-v8a/libbare-kit.so': engine }))
    const old = path.join(DIR, 'old.apk')
    apk(old, 100000)
    apk(path.join(COPY, 'next.apk'), 120000)
    const built = () => (fs.existsSync(path.join(COPY, 'apk-passwords')) ? fs.readFileSync(path.join(COPY, 'apk-passwords'), 'utf8') : '')
    const handset = await install('handset', PHONE, { apk: old })
    writePackage({ version: '1.3.0' })
    apkKey = path.join(DIR, 'нет.jks')
    run = await command(['publish'], [HEIR, APK_PASSWORD], '46.0.0')
    report.check('названного ключа нет — отказ, а не выпуск без телефона', run.code === 1 && /Ключа подписи нет/.test(run.text), tail(run))
    apkKey = APK_KEY
    run = await command(['publish'], [HEIR, 'не тот'], '46.0.0')
    report.check('пароль неверный: сказано до сборки', run.code === 1 && /Неверный пароль ключа APK/.test(run.text) && built() === '' && readPackage().apkCert === '', tail(run))
    run = await command(['publish', 'Рус // ' + 'x'.repeat(501)], [HEIR, APK_PASSWORD], '46.0.0')
    report.check('перевод длиннее 500 знаков: сказано до пароля и сборки', run.code === 1 && /длиннее 500 знаков/.test(run.text) && !/Пароль/.test(run.text) && built() === '', tail(run))
    serving = start(['publish', 'Для всех // For', 'everyone'], [HEIR, APK_PASSWORD], '46.0.0')
    report.check('выпущено и для телефона', (await says(serving, /Раздаю версию 1\.3\.0/)) && /Файл для первой установки: out.android.Kot-1\.3\.0\.apk/.test(serving.text), tail(serving))
    const cert = readPackage().apkCert
    report.check('пароль дошёл до сборки, на экран не попал, отпечаток ключа записан', built().trim() === APK_PASSWORD && !serving.text.includes(APK_PASSWORD) && /^[0-9a-f]{64}$/.test(cert), cert)
    report.check('телефон собрал новый APK', (await ready(handset, '1.3.0')) && fs.readFileSync(handset.updateFile()).equals(fs.readFileSync(path.join(COPY, 'next.apk'))) && handset.updates.state().notes === 'Для всех', JSON.stringify(handset.updates.state()))
    report.check('с двумя текстами: у каждого свой язык, напоминания о переводе нет', handset.updates.state().notesEn === 'For everyone' && !/Английского текста нет/.test(serving.text), JSON.stringify(handset.updates.state()))
    await stop(serving)
    writePackage({ version: '1.4.0' })
    apkKey = other
    run = await command(['publish'], [HEIR, APK_PASSWORD], '46.0.0')
    report.check('другим ключом APK не выпустить', run.code === 1 && /Это другой ключ/.test(run.text) && readPackage().apkCert === cert, tail(run))
    serving = start(['publish', '--no-phone', 'Только компьютер'], [HEIR], '46.0.0')
    report.check('--no-phone: ключ APK не нужен', (await says(serving, /Раздаю версию 1\.4\.0/)) && /Выпуск без Android/.test(serving.text), tail(serving))
    report.check('без перевода выпуск идёт, но о нём напоминают', /Английского текста нет/.test(serving.text))
    report.check('у телефона остались оба текста о его версии', (await ready(handset, '1.3.0')) && handset.updates.state().notesEn === 'For everyone', JSON.stringify(handset.updates.state()))
    report.check('компьютер получил её, телефон остался при своей', (await ready(user, '1.4.0')) && user.updates.state().notes === 'Только компьютер' && (await ready(handset, '1.3.0')) && handset.updates.state().notes === 'Для всех', JSON.stringify(handset.updates.state()))
    await stop(serving)
  } finally {
    for (const app of apps) await app.close()
    for (const child of running) child.kill()
    await testnet.destroy()
  }
  process.exit(report.finish() === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
