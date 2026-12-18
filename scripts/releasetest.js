// Проверка команд выпуска (scripts/release.js): ключ, запасной ключ, замена ключа, раздача.
//
//   npm run releasetest
//
// Команды меняют package.json, поэтому работают в копии проекта: .data/releasetest. Ключи и пароли там
// проверочные, сеть — местные узлы DHT. Настоящих ключей и package.json проекта проверка не трогает.
// Сборку заменяет заглушка: настоящую делает npm run updatetest.
const { spawn } = require('child_process')
const createTestnet = require('hyperdht/testnet')
const path = require('path')
const fs = require('fs')
const { createReport, sleep } = require('../test/helpers')
const { createSecret } = require('../core/identity')
const Messenger = require('../core/messenger')

const ROOT = path.join(__dirname, '..')
const DIR = path.join(ROOT, '.data', 'releasetest')
const COPY = path.join(DIR, 'kot')
const KEYS = path.join(DIR, 'keys')
const FLASH = path.join(DIR, 'flash')
const RESERVE = path.join(FLASH, 'kot-reserve.key')
const MAIN = 'первый пароль'
const SPARE = 'запасной пароль'
const HEIR = 'второй пароль'

const readPackage = () => JSON.parse(fs.readFileSync(path.join(COPY, 'package.json'), 'utf8'))
const writePackage = (change) => fs.writeFileSync(path.join(COPY, 'package.json'), JSON.stringify({ ...readPackage(), ...change }, null, 2))
const keyFiles = () => fs.readdirSync(KEYS).sort().join()

async function until(test, timeout = 30000) {
  for (const started = Date.now(); Date.now() - started < timeout; await sleep(100)) if (await test()) return true
  return false
}

// Вместо npm run package и package:linux: папка сборки из двух файлов Electron и крошечного кода
const STUB = `
const fs = require('fs')
const pkg = require('./package.json')
const system = process.argv[2]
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
  for (const dir of [COPY, FLASH]) fs.mkdirSync(dir, { recursive: true })
  for (const name of ['core', 'scripts']) fs.cpSync(path.join(ROOT, name), path.join(COPY, name), { recursive: true })
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(COPY, 'node_modules'), 'junction')
  fs.writeFileSync(path.join(COPY, 'stub.js'), STUB)
  fs.writeFileSync(path.join(COPY, 'root.js'), DRIVE_ROOT)
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(COPY, 'package.json'))
  writePackage({ version: '1.0.0', releaseKey: '', reserveKey: '', electronBase: { win32: '45.0.0', linux: '45.0.0' }, scripts: { package: 'node stub.js win32', 'package:linux': 'node stub.js linux' } })

  const testnet = await createTestnet(3)
  const bootstrap = testnet.bootstrap.map(({ host, port }) => host + ':' + port).join()
  const running = new Set()
  // Запускает команду; answers — что человек наберёт на вопросы о паролях
  const start = (args, answers = [], electron = '45.0.0') => {
    const env = { ...process.env, KOT_RELEASE_DIR: KEYS, KOT_RELEASE_BOOTSTRAP: bootstrap, STUB_ELECTRON: electron, NODE_OPTIONS: '--require ./root.js' }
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
  const install = async (name, platform = 'win32-x64') => {
    const pkg = readPackage()
    const root = path.join(DIR, name)
    fs.mkdirSync(path.join(root, 'kot'), { recursive: true })
    fs.writeFileSync(path.join(root, 'kot', 'package.json'), JSON.stringify(pkg))
    const update = { key: pkg.releaseKey, reserve: pkg.reserveKey || null, root, version: pkg.version, electron: '45.0.0', platform, unpack: require('../worker/shell').unpack, probe: async () => true }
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
    let serving = start(['publish', 'Новый', 'Electron'], [MAIN], '46.0.0')
    report.check('версия выпущена вместе с Electron и раздаётся', (await says(serving, /Раздаю версию 1\.1\.0/)) && /Укладываю Electron 46\.0\.0 \(Windows\)/.test(serving.text) && /Укладываю Electron 46\.0\.0 \(Linux\)/.test(serving.text) && !/ВНИМАНИЕ|Запасного ключа нет/.test(serving.text), tail(serving))
    report.check('Kot у человека получил и код, и Electron', (await ready(user, '1.1.0')) && fs.readFileSync(path.join(DIR, 'user', 'shell.next', 'version'), 'utf8') === '46.0.0')
    const own = (name) => [...fs.readdirSync(path.join(DIR, name, 'kot.next')), ...fs.readdirSync(path.join(DIR, name, 'shell.next'))].sort().join()
    report.check('Kot в Linux получил свою сборку той же версии', (await ready(penguin, '1.1.0')) && own('penguin') === 'Kot,linux.node,package.json,version' && own('user') === 'Kot.exe,package.json,version,win32.node', own('penguin'))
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
