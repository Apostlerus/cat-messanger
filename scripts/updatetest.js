// Проверка обновления на собранном приложении: новая версия приходит по сети, ставится и работает,
// а сломанная сама уступает место прежней.
//
// Берёт папку после npm run package, делает из неё копию со своим, проверочным ключом выпуска и выпускает
// для неё версии одну за другой. Сеть — местные узлы DHT. Всё лежит в .data/updatetest, данные приложения
// тоже: настоящих данных и настоящего ключа проверка не видит.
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
const { Packed, processesIn, freePort, q } = require('./packed')
const { Publisher, listFiles } = require('./release/publisher')
const pkg = require('../package.json')

const ROOT = path.join(__dirname, '..')
const BUILT = path.join(ROOT, 'out', pkg.productName + '-win32-x64')
const DIR = path.join(ROOT, '.data', 'updatetest')
const APP = path.join(DIR, 'app')
const RES = path.join(APP, 'resources')
const SOURCE = path.join(DIR, 'source')
const EXE = path.join(APP, pkg.productName + '.exe')
const DATA = path.join(DIR, 'data')
const TIMEOUT = 8 * 60 * 1000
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
  for (const { pid } of processesIn(APP)) {
    try {
      process.kill(pid)
    } catch {}
  }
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
    return publisher.publish({ code: SOURCE, electron, keyPair: pair, ...options })
  }

  fs.cpSync(BUILT, APP, { recursive: true })
  makeSource('1.0.0')
  fs.copyFileSync(path.join(SOURCE, 'package.json'), path.join(RES, 'kot', 'package.json'))
  await publisher.publish({ code: SOURCE, electron, keyPair: pair })

  const killer = setTimeout(() => {
    console.log('\nНе уложились в ' + TIMEOUT / 1000 + ' секунд, останавливаю')
    killAll()
    process.exit(1)
  }, TIMEOUT)

  let app = null
  const options = { exe: EXE, args: ['--bootstrap', testnet.bootstrap.map((n) => n.host + ':' + n.port).join(',')], env: { LOCALAPPDATA: DATA }, show }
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
    await app.type('unlock-input', PASSCODE)
    await app.click('unlock-submit')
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
    await app.click('unlock-submit')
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
    const denied = acl('/deny', user + ':(OI)(CI)(WD,AD)')
    try {
      await publish('1.0.10')
      const blocked = denied === 0 && (await notice('blocked', '1.0.10').catch((err) => err.message))
      report.check('в папку программы нельзя писать: окно объясняет, что делать', String(blocked).includes('нельзя писать'), String(blocked))
    } finally {
      acl('/remove:d', user)
    }

    // ---------------------------------------------------------------
    report.step('6. После выхода ничего не осталось')
    const errors = app.errors
    report.check('приложение закрылось само, процессов не осталось', await quit())
    report.check('ошибок в окне не было', errors.length === 0, errors.join(' | '))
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
