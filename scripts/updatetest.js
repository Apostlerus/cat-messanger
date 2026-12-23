// Проверка обновления на собранном приложении: новая версия приходит по сети, ставится и работает,
// а сломанная сама уступает место прежней.
//
// Берёт папку после npm run package, делает из неё копию со своим, проверочным ключом выпуска и выпускает
// для неё версии одну за другой. Сеть — местные узлы DHT. Всё лежит в .data/updatetest, данные приложения
// тоже: настоящих данных и настоящего ключа проверка не видит.
//
// Отдельно — обновление Electron: вторая копия собрана с прежним, а по сети ей приходит нынешний. Прежний берётся
// из того, что npm уже скачивал на этот компьютер (%LOCALAPPDATA%\electron\Cache); сама проверка ничего не качает.
// В Linux прежний — тот же самый Electron, в котором исправлен один номер версии: подписи у программы там нет.
//
// Запуск: npm run updatetest                после npm run package; около двух минут
//   npm run updatetest -- --show            показать окна и снять плашку о новой версии
require('../core/guard')
const { spawnSync } = require('child_process')
const createTestnet = require('hyperdht/testnet')
const crypto = require('hypercore-crypto')
const path = require('path')
const fs = require('fs')
const { createReport, sleep } = require('../test/helpers')
const { Packed, processesIn, freePort, q, SYSTEM } = require('./packed')
const { linux } = require('../electron/linux')
const { Publisher, listFiles } = require('./release/publisher')
const { newer } = require('../core/releases')

const ROOT = path.join(__dirname, '..')
const BUILT = SYSTEM.built
const PLATFORM = linux ? 'linux-x64' : 'win32-x64'
const DIR = path.join(ROOT, '.data', 'updatetest')
const APP = path.join(DIR, 'app')
const RES = path.join(APP, 'resources')
const SOURCE = path.join(DIR, 'source')
const EXE = path.join(APP, SYSTEM.exe)
const DATA = path.join(DIR, 'data')
// Копия на прежнем Electron
const OLD_APP = path.join(DIR, 'app-old')
const OLD_RES = path.join(OLD_APP, 'resources')
const TIMEOUT = 12 * 60 * 1000
const show = process.argv.includes('--show')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const versionIn = (name) => {
  try {
    return readJson(path.join(RES, name, 'package.json')).version
  } catch {
    return null
  }
}
const launcherState = () => {
  try {
    return readJson(path.join(RES, 'kot.json'))
  } catch {
    return {}
  }
}
// Вставляет строку в начало файла новой версии: так получаются сломанные
const prepend = (file, line) => {
  const full = path.join(SOURCE, ...file.split('/'))
  fs.writeFileSync(full, line + '\n' + fs.readFileSync(full, 'utf8'))
}
async function until(test, timeout = 60000) {
  for (const started = Date.now(); Date.now() - started < timeout; await sleep(150)) if (await test()) return true
  return false
}
// Остановить можно только то, что запущено из папки проверки: другого Kot это не касается
function killAll() {
  for (const { pid } of [...processesIn(APP), ...processesIn(OLD_APP)]) {
    try {
      process.kill(pid)
    } catch {}
  }
}

// Папка собранного приложения на прежнем Electron, но с нынешним кодом
function makeOld(older) {
  fs.rmSync(OLD_APP, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
  if (linux) {
    fs.cpSync(BUILT, OLD_APP, { recursive: true })
    const exe = path.join(OLD_APP, SYSTEM.exe)
    const program = fs.readFileSync(exe)
    const next = fs.readFileSync(path.join(BUILT, 'version'), 'utf8').trim()
    for (let at = program.indexOf(next); at !== -1; at = program.indexOf(next, at + 1)) program.write(older.version, at)
    fs.writeFileSync(exe, program)
    fs.writeFileSync(path.join(OLD_APP, 'version'), older.version)
    return
  }
  fs.mkdirSync(OLD_APP)
  const unzip = spawnSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', older.zip, '-C', OLD_APP], { windowsHide: true })
  if (unzip.status !== 0) throw new Error('не распаковался ' + older.zip)
  fs.renameSync(path.join(OLD_APP, 'electron.exe'), path.join(OLD_APP, SYSTEM.exe))
  fs.rmSync(OLD_RES, { recursive: true })
  fs.cpSync(path.join(BUILT, 'resources'), OLD_RES, { recursive: true })
}

// Самый новый Electron старше нынешнего из скачанных раньше: { version, zip }. null — такого нет
function olderElectron(than) {
  // Номер той же длины: заменяется прямо в файле программы
  if (linux) return { version: than.replace(/\d$/, (last) => (last === '0' ? '9' : String(last - 1))).replace(/^\d+/, (major) => (than.endsWith('0') ? String(major - 1) : major)) }
  const cache = path.join(process.env.LOCALAPPDATA || '', 'electron', 'Cache')
  const found = []
  for (const dir of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const inner = path.join(cache, dir)
    if (!fs.statSync(inner).isDirectory()) continue
    for (const name of fs.readdirSync(inner)) {
      const match = /^electron-v(\d+\.\d+\.\d+)-win32-x64\.zip$/.exec(name)
      if (match !== null && newer(than, match[1])) found.push({ version: match[1], zip: path.join(inner, name) })
    }
  }
  return found.sort((a, b) => (newer(a.version, b.version) ? -1 : 1))[0] || null
}

async function main() {
  if (!fs.existsSync(path.join(BUILT, 'resources', 'kot', 'package.json'))) {
    console.error('Нет собранного приложения в ' + BUILT + '. Сначала: npm run package')
    process.exit(2)
  }
  const report = createReport('Обновление собранного приложения')
  killAll()
  fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
  fs.mkdirSync(DATA, { recursive: true })

  const testnet = await createTestnet(3)
  const pair = crypto.keyPair()
  const publisher = new Publisher({ dir: path.join(DIR, 'release'), publicKey: pair.publicKey, bootstrap: testnet.bootstrap })
  await publisher.open()
  await publisher.start(pair)
  await publisher.serve()
  const electron = fs.readFileSync(path.join(BUILT, 'version'), 'utf8').trim()

  // Новая версия — копия собранного кода с другим номером и, если надо, с правкой
  const makeSource = (version, change = () => {}) => {
    fs.rmSync(SOURCE, { recursive: true, force: true })
    fs.cpSync(path.join(BUILT, 'resources', 'kot'), SOURCE, { recursive: true })
    const file = path.join(SOURCE, 'package.json')
    fs.writeFileSync(file, JSON.stringify({ ...readJson(file), version, releaseKey: publisher.key }, null, 2))
    change()
  }
  const publish = async (version, change, options = {}) => {
    makeSource(version, change)
    return publisher.publish(forSystem({ code: SOURCE, electron, ...options }))
  }
  // Kot в Linux берёт из выпуска свою часть. Часть для Windows там тоже должна быть: здесь она та же самая
  const forSystem = ({ notes = '', ...built }) => (linux ? { code: built.code, electron, notes, keyPair: pair, others: { [PLATFORM]: built } } : { ...built, notes, keyPair: pair })

  fs.cpSync(BUILT, APP, { recursive: true })
  makeSource('1.0.0')
  fs.copyFileSync(path.join(SOURCE, 'package.json'), path.join(RES, 'kot', 'package.json'))
  await publisher.publish(forSystem({ code: SOURCE, electron }))

  const killer = setTimeout(() => {
    console.log('\nНе уложились в ' + TIMEOUT / 1000 + ' секунд, останавливаю')
    killAll()
    process.exit(1)
  }, TIMEOUT)

  let app = null
  const options = { exe: EXE, args: ['--language', 'ru', '--bootstrap', testnet.bootstrap.map((n) => n.host + ':' + n.port).join(',')], env: { [SYSTEM.dataVar]: DATA }, show }
  const start = async () => new Packed('u', await freePort(), options)
  const launch = async () => {
    app = await start()
    await app.connect()
  }
  // Приложение перезапустило себя: прежнее окно закрылось, ждём новое на том же порту
  const reconnect = async () => {
    await until(() => app.socket.readyState === 3)
    app.errors = []
    await app.connect({ restarted: true, timeout: 60000 })
  }
  const gone = () => until(() => processesIn(APP).length === 0, 30000)
  const quit = async () => {
    app.command('Runtime.evaluate', { expression: 'window.close()' }).catch(() => {})
    return gone()
  }
  const notice = (state, version, timeout = 60000) =>
    app.waitFor(`(() => { const el = ${q('update-notice')}; return !!el && el.dataset.state === '${state}' && el.textContent.includes('${version}') && el.textContent })()`, 'плашка ' + state + ' ' + version, timeout)
  // Версия, которую показывает само окно, в меню
  const shown = async () => {
    await app.openMenu()
    const text = await app.waitFor(`((${q('version')} || {}).textContent || '').match(/версия ([\\d.]+)/)?.[1]`, 'версия в меню')
    await app.closeMenu()
    return text
  }
  const restart = async () => {
    await app.click('update-restart')
    await reconnect()
  }
  const still = async (version) => ({ shown: await shown(), kot: versionIn('kot'), good: (await shown()) === version && versionIn('kot') === version })
  // С шага 4 у Kot код-пароль: после запуска и перезапуска окно открывается экраном блокировки
  const PASSCODE = 'кот 2580'
  const unlock = async () => {
    await app.waitFor(`!!${q('unlock-input')}`, 'экран блокировки', 60000)
    await app.type('unlock-input', PASSCODE) // набранный целиком код окно проверяет само (с 0.25.0)
    await app.waitFor(`!!${q('app')}`, 'приложение открылось', 60000)
  }

  try {
    // ---------------------------------------------------------------
    report.step('1. Новая версия приходит сама')
    await launch()
    await app.click('setup-create')
    const address = await app.address()
    report.check('приложение версии 1.0.0 работает, плашки нет', (await shown()) === '1.0.0' && !(await app.has('update-notice')))
    const result = await publish('1.0.1', undefined, { notes: 'Стикеры с манулом' })
    report.check('выпущена 1.0.1: в сеть добавлен один изменившийся файл', result.added.files === 1, 'файлов ' + result.total + ', добавлено ' + result.added.files + ', байт ' + result.added.bytes)
    const text = await notice('ready', '1.0.1')
    report.check('окно говорит, что версия готова и что в ней нового', text.includes('Стикеры с манулом'), text)
    if (show) report.check('снимок плашки снят', (await app.shot(path.join(DIR, 'notice.png'))) !== null)
    report.check('работает ещё прежняя, новая ждёт рядом', versionIn('kot') === '1.0.0' && versionIn('kot.next') === '1.0.1')

    const again = await start()
    const code = await Promise.race([again.exited, sleep(20000).then(() => 'не вышел')])
    report.check('второй щелчок по значку при открытом Kot ничего не подменяет', code === 1 && versionIn('kot') === '1.0.0' && versionIn('kot.next') === '1.0.1', 'код ' + code)

    // Путь к программе, из которой работает ядро: на него у брандмауэра правило
    const corePath = () => (processesIn(APP).find((p) => p.core) || {}).file
    const core = corePath()
    await restart()
    report.check('«Перезапустить»: Kot сам закрылся и открылся версией 1.0.1', (await still('1.0.1')).good && versionIn('kot.prev') === '1.0.0')
    report.check('личность та же, плашки больше нет', (await app.address()) === address && !(await app.has('update-notice')))
    report.check('путь к Kot.exe, из которого работает ядро, не изменился: брандмауэр не спросит заново', core !== undefined && corePath() === core, path.relative(APP, core || ''))
    report.check('новая версия признана рабочей', launcherState().trial === undefined, JSON.stringify(launcherState()))

    // ---------------------------------------------------------------
    report.step('2. «Позже»: новая версия встаёт при следующем запуске')
    // Второй экземпляр из той же папки: обновлением занят первый
    const second = new Packed('v', await freePort(), options)
    await second.connect()
    await second.click('setup-create')
    await second.address()
    await publish('1.0.2')
    await notice('ready', '1.0.2')
    const whole = listFiles(SOURCE).join() === listFiles(path.join(RES, 'kot.next')).join()
    report.check('при двух открытых экземплярах новую версию собирает один, и она целая', whole && !(await second.has('update-notice')) && !fs.existsSync(path.join(RES, 'kot.part')))
    second.command('Runtime.evaluate', { expression: 'window.close()' }).catch(() => {})
    await second.exited
    await app.click('update-later')
    report.check('плашка убрана, работа продолжается', !(await app.has('update-notice')) && (await still('1.0.1')).good)
    report.check('приложение закрылось само, процессов не осталось', await quit())
    await launch()
    report.check('следующий запуск — уже 1.0.2', (await still('1.0.2')).good)

    // ---------------------------------------------------------------
    report.step('3. Сломанная версия уступает место прежней')
    const broken = async (title, version, change) => {
      await publish(version, change)
      await notice('ready', version)
      await restart()
      await sleep(1500)
      const now = await still('1.0.2')
      report.check(title + ': Kot сам вернулся к 1.0.2', now.good && launcherState().bad === version, 'в окне ' + now.shown + ', ' + JSON.stringify(launcherState()))
      report.check('  и больше эту версию не предлагает', !(await app.has('update-notice')) && versionIn('kot.next') === null && (await app.address()) === address)
    }
    await broken('код падает сразу', '1.0.3', () => prepend('electron/main.js', "throw new Error('сломано нарочно')"))
    await broken('ядро не запускается', '1.0.4', () => prepend('core/messenger.js', "throw new Error('сломано нарочно')"))

    await publish('1.0.5', () => prepend('electron/main.js', 'process.exit(7)'))
    await notice('ready', '1.0.5')
    await quit()
    const codes = []
    for (let i = 0; i < 2; i++) codes.push(await (await start()).exited)
    report.check('версия, которая гасит весь процесс, запускалась дважды', codes.join() === '7,7' && versionIn('kot') === '1.0.5', 'коды ' + codes.join())
    await launch()
    report.check('на третий раз Kot запустил прежнюю', (await still('1.0.2')).good && launcherState().bad === '1.0.5', JSON.stringify(launcherState()))

    await publish('1.0.6', () => fs.writeFileSync(path.join(SOURCE, 'renderer', 'dist', 'index.html'), '<!doctype html><title>пусто</title>'))
    await notice('ready', '1.0.6')
    await quit()
    for (let i = 0; i < 2; i++) {
      const empty = await start()
      await empty.connect()
      await sleep(1500)
      empty.command('Runtime.evaluate', { expression: 'window.close()' }).catch(() => {})
      await gone()
    }
    await launch()
    report.check('версия с пустым окном: на третий раз тоже прежняя', (await still('1.0.2')).good && launcherState().bad === '1.0.6', JSON.stringify(launcherState()))

    // ---------------------------------------------------------------
    report.step('4. Исправленная версия и код-пароль')
    await app.menu('passcode-button')
    await app.type('passcode-new', PASSCODE)
    await app.type('passcode-repeat', PASSCODE)
    await app.click('passcode-submit')
    await app.waitFor(`!!${q('passcode-on')}`, 'код включён')
    await app.click('dialog-close')
    await publish('1.0.7')
    await notice('ready', '1.0.7')
    await quit()
    let locked = 0
    for (let i = 0; i < 3; i++) {
      await launch()
      if (await app.waitFor(`!!${q('unlock-input')}`, 'экран блокировки')) locked++
      if (i < 2) await quit()
    }
    report.check('три запуска без ввода кода прежнюю версию не возвращают', locked === 3 && versionIn('kot') === '1.0.7' && launcherState().trial === '1.0.7', JSON.stringify(launcherState()))
    await app.type('unlock-input', PASSCODE)
    await app.waitFor(`!!${q('app')}`, 'приложение открылось', 60000)
    report.check('после ввода кода версия признана рабочей, личность та же', (await still('1.0.7')).good && launcherState().trial === undefined && (await app.address()) === address)

    // ---------------------------------------------------------------
    report.step('4а. «Пропустить» и раздел «Обновление» в настройках')
    const skipFile = path.join(RES, 'kot.skip')
    const settingsState = (state, version) =>
      app.waitFor(
        `(() => { const el = ${q('update-settings')}; return !!el && el.dataset.state === '${state}' && el.textContent.includes('${version}') })()`,
        'раздел «Обновление»: ' + state + ' ' + version,
        60000
      )
    await publish('1.0.8', undefined, { notes: 'Версия, которую пропустят' })
    await notice('ready', '1.0.8')
    await app.click('update-skip')
    await app.waitFor(`!${q('update-notice')}`, 'плашка убрана')
    report.check(
      '«Пропустить»: плашки нет, собранная версия убрана, решение записано',
      versionIn('kot.next') === null && fs.existsSync(skipFile) && fs.readFileSync(skipFile, 'utf8') === '1.0.8',
      'kot.next ' + versionIn('kot.next')
    )
    await app.menu('update-section')
    report.check('в настройках видно, что версия пропущена', await settingsState('skipped', '1.0.8'))
    const notes = await app.eval(`(() => {
      const latest = ${q('update-notes')}
      const older = [...document.querySelectorAll('[data-testid="update-older-version"]')]
      return { latest: latest ? latest.dataset.version : null, items: latest ? latest.querySelectorAll('li').length : 0, older: older.length, open: ${q('update-older')}.open }
    })()`)
    report.check(
      'там же заметки о выпусках: последняя версия открыта, прежние свёрнуты',
      notes.latest !== null && notes.items > 0 && notes.older > 5 && notes.open === false,
      JSON.stringify(notes)
    )
    await app.click('dialog-close')
    report.check('приложение закрылось само', await quit())
    await launch()
    await unlock()
    report.check('после запуска пропущенная не встала и плашки о ней нет', (await still('1.0.7')).good && !(await app.has('update-notice')) && versionIn('kot.next') === null)
    await app.menu('update-section')
    await settingsState('skipped', '1.0.8')
    await app.click('update-unskip')
    report.check('«Всё-таки поставить»: версия собирается снова', (await settingsState('ready', '1.0.8')) && versionIn('kot.next') === '1.0.8' && !fs.existsSync(skipFile))
    await app.click('update-restart')
    await reconnect()
    await unlock()
    report.check('«Перезапустить» из настроек: работает 1.0.8', (await still('1.0.8')).good)

    // ---------------------------------------------------------------
    report.step('5. Что само не ставится')
    await publish('1.0.9', undefined, { electron: '99.0.0' })
    report.check('собрана под другой Electron: окно просит взять сборку целиком', (await notice('manual', '1.0.9')).includes('новую сборку') && versionIn('kot.next') === null)
    await app.click('update-later')
    // Запрет на запись в папку программы, как в Program Files. Снимается ниже и при любом сбое
    const acl = (...args) => spawnSync('icacls', [RES, ...args], { encoding: 'utf8', windowsHide: true }).status
    const user = process.env.USERDOMAIN + '\\' + process.env.USERNAME
    const forbid = () => (linux ? fs.chmodSync(RES, 0o555) || 0 : acl('/deny', user + ':(OI)(CI)(WD,AD)'))
    const allow = () => (linux ? fs.chmodSync(RES, 0o755) : acl('/remove:d', user))
    const denied = forbid()
    try {
      await publish('1.0.10')
      const blocked = denied === 0 && (await notice('blocked', '1.0.10').catch((err) => err.message))
      report.check('в папку программы нельзя писать: окно объясняет, что делать', String(blocked).includes(linux ? 'не смог перенести' : 'нельзя писать'), String(blocked))
    } finally {
      allow()
    }

    // ---------------------------------------------------------------
    report.step('6. После выхода ничего не осталось')
    const errors = app.errors
    report.check('приложение закрылось само, процессов не осталось', await quit())
    report.check('ошибок в окне не было', errors.length === 0, errors.join(' | '))

    // ---------------------------------------------------------------
    const older = olderElectron(electron)
    report.step('7. Вместе с версией приходит новый Electron' + (older === null ? '' : ': ' + older.version + ' → ' + electron))
    if (older === null) report.note('ПРОПУЩЕНО: на этом компьютере нет скачанного Electron старше ' + electron)
    else {
      const inOld = (name) => path.join(OLD_RES, name)
      const oldVersion = (name) => {
        try {
          return readJson(path.join(inOld(name), 'package.json')).version
        } catch {
          return null
        }
      }
      const shellState = () => {
        try {
          return readJson(inOld('shell.json'))
        } catch {
          return {}
        }
      }
      const electronIn = (dir) => {
        try {
          return fs.readFileSync(path.join(dir, 'version'), 'utf8').trim()
        } catch {
          return null
        }
      }
      // Копия того же Kot на прежнем Electron. Рядом — чужой файл: обновление не должно его тронуть
      makeOld(older)
      fs.writeFileSync(path.join(OLD_APP, 'моё.txt'), 'чужой файл')
      makeSource('1.1.0')
      fs.copyFileSync(path.join(SOURCE, 'package.json'), path.join(OLD_RES, 'kot', 'package.json'))

      const oldOptions = { ...options, exe: path.join(OLD_APP, SYSTEM.exe) }
      const open = async () => {
        app = new Packed('w', await freePort(), oldOptions)
        await app.connect()
      }
      const engine = () => app.eval(`(navigator.userAgent.match(/Electron\\/([\\d.]+)/) || [])[1]`)
      const closed = () => until(() => processesIn(OLD_APP).length === 0, 30000)
      const close = () => {
        app.command('Runtime.evaluate', { expression: 'window.close()' }).catch(() => {})
        return closed()
      }
      await open()
      await app.click('setup-create')
      const owner = await app.address()
      report.check('Kot работает на прежнем Electron', (await engine()) === older.version && electronIn(OLD_APP) === older.version, await engine())

      const started = Date.now()
      const sent = await publish('1.1.1', undefined, { base: older.version, shell: BUILT, notes: 'Новый Electron' })
      report.check('выпущена версия с Electron ' + electron, sent.shells[PLATFORM].version === electron && sent.shells[PLATFORM].bytes > 50e6, Math.round(sent.shells[PLATFORM].bytes / 1e6) + ' МБ, выпуск занял ' + Math.round((Date.now() - started) / 1000) + ' с')
      await app.menu('update-section')
      const progress = await app.waitFor(`(() => { const el = ${q('update-progress')}; return el && el.textContent })()`, 'сколько скачано', 120000).catch(() => null)
      report.check('в настройках видно, сколько уже скачано', /\d+.* из \d+.*МБ/.test(progress || ''), progress)
      await app.click('dialog-close')
      await notice('ready', '1.1.1', 180000)
      report.check('готовы и код, и Electron, а работает ещё прежнее', oldVersion('kot.next') === '1.1.1' && electronIn(inOld('shell.next')) === electron && electronIn(OLD_APP) === older.version && !fs.existsSync(inOld('shell.part')))

      // Файл в папке языков держит другая программа: часть файлов уже переехала, и всё должно вернуться.
      // В Linux открытый файл переезду не мешает, зато папку, в которую нельзя писать, не перенести
      const languages = path.join(OLD_APP, 'locales')
      const held = linux ? fs.chmodSync(languages, 0o555) : fs.openSync(path.join(languages, 'ru.pak'), 'r')
      const filesBefore = listFiles(OLD_APP).filter((file) => !file.startsWith('resources/')).join()
      await app.click('update-restart')
      await reconnect()
      report.check(
        'один файл занят: замена отменена целиком, Kot открылся на прежнем Electron и предложит ещё раз',
        (await engine()) === older.version && listFiles(OLD_APP).filter((file) => !file.startsWith('resources/')).join() === filesBefore && shellState().tries === 1 && electronIn(inOld('shell.next')) === electron,
        JSON.stringify({ ...shellState(), names: undefined, fresh: undefined })
      )
      if (linux) fs.chmodSync(languages, 0o755)
      else fs.closeSync(held)
      await app.waitFor(`!!${q('update-restart')}`, 'плашка снова на месте', 60000)

      const pressed = Date.now()
      await app.click('update-restart')
      await reconnect()
      report.check('«Перезапустить»: открылся тот же Kot уже на новом Electron', (await engine()) === electron && oldVersion('kot') === '1.1.1' && electronIn(OLD_APP) === electron, (await engine()) + ', за ' + ((Date.now() - pressed) / 1000).toFixed(1) + ' с')
      report.check('личность та же, путь к Kot.exe тот же, чужой файл на месте', (await app.address()) === owner && processesIn(OLD_APP).some((p) => p.file.toLowerCase() === oldOptions.exe.toLowerCase()) && fs.readFileSync(path.join(OLD_APP, 'моё.txt'), 'utf8') === 'чужой файл')
      const wanted = listFiles(BUILT).filter((file) => !file.startsWith('resources/')).join()
      const present = listFiles(OLD_APP).filter((file) => !file.startsWith('resources/') && file !== 'моё.txt').join()
      report.check('рядом с Kot.exe ровно файлы нового Electron, от прежнего ничего не осталось', wanted === present)
      report.check('страж ушёл, прежний Electron убран с диска', await until(() => !fs.existsSync(inOld('shell.prev')) && !fs.existsSync(inOld('shell.next')), 60000), fs.readdirSync(OLD_RES).join(', '))
      report.check('новый признан рабочим', shellState().confirmed === electron && !(await app.has('update-notice')), JSON.stringify({ ...shellState(), names: undefined }))
      report.check('закрылся и открылся снова', (await close()) && (await open().then(() => true)) && (await engine()) === electron && (await app.address()) === owner)
      const oldErrors = app.errors
      report.check('ошибок в окне не было', (await close()) && oldErrors.length === 0, oldErrors.join(' | '))

      // Новый Electron прошёл пробу, но сам Kot в нём не открывается: страж должен вернуть прежний
      const back = async () => {
        makeOld(older)
        makeSource('1.1.1')
        fs.copyFileSync(path.join(SOURCE, 'package.json'), path.join(OLD_RES, 'kot', 'package.json'))
      }
      await back()
      await open()
      await publish('1.1.2', () => prepend('electron/main.js', `if (process.versions.electron === '${electron}') process.exit(7)`), { base: older.version, shell: BUILT })
      await notice('ready', '1.1.2', 180000)
      const again2 = Date.now()
      await app.click('update-restart')
      await reconnect()
      report.check(
        'в новом Electron Kot не открылся: страж вернул прежний, и Kot работает в нём',
        (await engine()) === older.version && electronIn(OLD_APP) === older.version && oldVersion('kot') === '1.1.2' && fs.readFileSync(inOld('shell.bad'), 'utf8') === electron,
        (await engine()) + ', за ' + ((Date.now() - again2) / 1000).toFixed(1) + ' с'
      )
      report.check('личность та же, второй раз этот Electron не берётся', (await app.address()) === owner && !(await app.has('update-notice')) && !fs.existsSync(inOld('shell.next')))
      report.check('от неудачной попытки на диске ничего не осталось', await until(() => !fs.existsSync(inOld('shell.prev')) && !fs.existsSync(inOld('shell.old')), 60000), fs.readdirSync(OLD_RES).join(', '))
      report.check('приложение закрылось само, процессов не осталось', await close())
    }
  } catch (err) {
    report.check('проверка дошла до конца', false, err.message)
    if (app !== null) report.note('вывод: ' + app.lines.join('').trim().split(/\r?\n/).slice(-8).join(' / '))
    report.note('запускатель: ' + JSON.stringify(launcherState()) + ', папки: ' + fs.readdirSync(RES).join(', '))
  } finally {
    clearTimeout(killer)
    killAll()
    await publisher.close()
    await testnet.destroy()
  }

  const failed = report.finish()
  if (failed === 0 && !show) {
    await sleep(500)
    fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
  }
  process.exit(failed === 0 ? 0 : 1)
}

main()
