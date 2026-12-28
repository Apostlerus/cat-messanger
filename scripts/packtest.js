// Проверка собранного приложения: того, что получит человек, а не кода из папки проекта.
//
// Запускает два экземпляра Kot.exe и проходит в их окнах путь «личность → чат → сообщение → звонок → код-пароль».
// Как управляют окном собранного приложения — scripts/packed.js.
// Кнопки нажимаются и поля заполняются в настоящей странице; результат читается из неё же.
//
// Запуск: npm run packtest                       папка после npm run package: out/Kot-win32-x64, в Linux out/Kot-linux-x64
//   npm run packtest -- --exe "<Kot.exe>"        другой экземпляр: установленный или распакованный из zip
//   npm run packtest -- --public                 через общую сеть Holepunch, а не местные узлы DHT
//   npm run packtest -- --show                   показывать окна и снимать их (по умолчанию скрыты)
//
// Скрытое окно кадров не рисует, и снимок через порт отладки с него не получить. Поэтому снимки
// (.data/packtest/) делаются только с флагом --show, и только когда на экране одно окно приложения:
// окно, целиком закрытое другим, тоже не рисуется.
//
// Данные экземпляров проверки лежат там же, где у установленного приложения:
// %LOCALAPPDATA%\kot-data\pack-a и pack-b, в Linux ~/.local/share/kot-data. Проверка удаляет их до и после себя.
// Данные обычного экземпляра (папка «a» рядом с ними) она не трогает.
require('../core/guard')
const path = require('path')
const fs = require('fs')
const createTestnet = require('hyperdht/testnet')
const { createReport, sleep } = require('../test/helpers')
const { Packed, processesIn, freePort, q, SYSTEM } = require('./packed')

const ROOT = path.join(__dirname, '..')
const SHOTS = path.join(ROOT, '.data', 'packtest')
const TIMEOUT = 240000
const NAMES = ['pack-a', 'pack-b']

function option(name) {
  const at = process.argv.indexOf(name)
  return at === -1 ? null : process.argv[at + 1] || null
}

const usePublic = process.argv.includes('--public')
const show = process.argv.includes('--show')
const EXE = path.resolve(option('--exe') || path.join(SYSTEM.built, SYSTEM.exe))
const APP_DIR = path.dirname(EXE)
// Сюда пишет собранное приложение: та же папка, что в electron/main.js
const DATA = path.join(SYSTEM.dataHome(), 'kot-data')
const CODE = 'кот 2580'

function cleanData() {
  for (const name of NAMES) fs.rmSync(path.join(DATA, name), { recursive: true, force: true })
  // Общую папку убираем, только если в ней ничего не осталось: там могут лежать данные обычного экземпляра
  try {
    fs.rmdirSync(DATA)
  } catch {}
}

// Библиотеки в папке node_modules, вложенные тоже
function librariesIn(dir) {
  if (!fs.existsSync(dir)) return []
  const names = fs.readdirSync(dir).flatMap((name) => (name.startsWith('@') ? fs.readdirSync(path.join(dir, name)).map((one) => name + '/' + one) : [name]))
  return names.filter((name) => fs.existsSync(path.join(dir, name, 'package.json'))).flatMap((name) => [{ name, dir: path.join(dir, name) }, ...librariesIn(path.join(dir, name, 'node_modules'))])
}

async function main() {
  if (!fs.existsSync(EXE)) {
    console.error('Нет файла ' + EXE)
    console.error('Сначала соберите приложение: npm run package. Или укажите путь: npm run packtest -- --exe "<Kot.exe>"')
    process.exit(2)
  }

  const report = createReport('Проверка собранного приложения: личность, чат, сообщения')
  report.note('приложение: ' + EXE)
  report.note('данные: ' + DATA)

  cleanData()
  fs.rmSync(SHOTS, { recursive: true, force: true })
  fs.mkdirSync(SHOTS, { recursive: true })
  // Что из этой папки уже запущено до нас (например, человек открыл установленное приложение): это не наше
  const before = new Set(processesIn(APP_DIR).map((p) => p.pid))

  const testnet = usePublic ? null : await createTestnet(3)
  // Язык системы у компьютеров разный, а проверка узнаёт надписи по-русски
  const netArgs = usePublic ? ['--language', 'ru'] : ['--language', 'ru', '--bootstrap', testnet.bootstrap.map((n) => n.host + ':' + n.port).join(',')]
  report.note(usePublic ? 'сеть: общая DHT Holepunch' : 'сеть: местные узлы DHT, интернет не нужен')

  // Linux без связки ключей: код-пароль обязателен, Kot просит придумать его до личности, а потом набирать при каждом
  // запуске. unlock: false — оставить экран блокировки, его проверяют
  let forced = false
  // Набранный целиком код окно проверяет само (с 0.25.0). Где код обязателен, его длина на диск не пишется: нажимаем кнопку
  const unlockWith = async (instance, code) => {
    await instance.type('unlock-input', code)
    if (forced) await instance.click('unlock-submit')
  }
  const running = new Set()
  const launch = async (name, { unlock = true } = {}) => {
    const instance = new Packed(name, await freePort(), { exe: EXE, args: netArgs, show })
    running.add(instance)
    instance.exited.then(() => running.delete(instance))
    await instance.connect()
    const first = await instance.waitFor(`['first-passcode', 'unlock-input', 'setup-create', 'app'].find((id) => document.querySelector('[data-testid="' + id + '"]'))`, 'первый экран', 60000)
    if (first === 'first-passcode') {
      forced = true
      await instance.type('passcode-new', CODE)
      await instance.type('passcode-repeat', CODE)
      await instance.click('passcode-submit')
    } else if (first === 'unlock-input' && unlock) {
      await unlockWith(instance, CODE)
      await instance.waitFor(`!!${q('app')}`, 'приложение открылось', 60000)
    }
    return instance
  }
  const killer = setTimeout(() => {
    console.log('\nНе уложились в ' + TIMEOUT / 1000 + ' секунд, останавливаю')
    for (const instance of running) instance.child.kill()
    process.exit(1)
  }, TIMEOUT)

  const errors = []
  const stop = async (instance) => {
    const code = await instance.quit()
    errors.push(...instance.errors.map((text) => instance.name + ': ' + text))
    return code
  }

  try {
    // ---------------------------------------------------------------
    report.step('1. Собранное приложение запускается и открывает свою страницу')
    let a = await launch('pack-a')
    // Русские буквы и пробелы в адресе страницы закодированы (%D0…), поэтому сначала возвращаем их в обычный вид
    const opened = decodeURIComponent(a.url)
    const inside = opened.toLowerCase().replace(/\\/g, '/').includes(APP_DIR.toLowerCase().replace(/\\/g, '/') + '/resources/kot/renderer/dist/index.html')
    report.check('окно открыло страницу из папки приложения', inside, opened)
    const agent = await a.eval('navigator.userAgent')
    report.check('это Electron', / Electron\/\d+/.test(agent), (agent.match(/Electron\/[\d.]+/) || [''])[0])
    report.check('личности на устройстве нет: окно предлагает создать её', (await a.waitFor(`!!${q('setup-create')}`, 'первый запуск').catch(() => false)) === true)

    // ---------------------------------------------------------------
    report.step('2. Создаётся личность: ядро работает в процессе самого Kot, отдельной программы нет')
    await a.click('setup-create')
    const addressA = await a.address().catch(() => '')
    report.check('в меню показан адрес из 52 знаков', addressA.length === 52, addressA)
    const procs = processesIn(APP_DIR).filter((p) => !before.has(p.pid))
    const core = procs.filter((p) => p.core)
    report.check('ядро запущено: один процесс ядра, и это Kot из папки приложения', core.length === 1 && core[0].name === SYSTEM.exe, core.map((p) => path.relative(APP_DIR, p.file)).join(', '))
    // Брандмауэр Windows спрашивает про каждую программу. Программа одна — и вопрос один, с именем Kot
    // (chrome_crashpad_handler — сторож падений из Electron для Linux: в сеть он не ходит)
    const programs = [...new Set(procs.map((p) => p.name))].filter((name) => name !== 'chrome_crashpad_handler')
    report.check('все процессы приложения — один и тот же Kot', programs.length === 1 && programs[0] === SYSTEM.exe, programs.join(', '))
    const strays = fs.readdirSync(APP_DIR, { recursive: true }).filter((file) => /(^|[\\/])bare\.exe$|\.bare$/i.test(file))
    report.check('в сборке нет bare.exe и модулей *.bare', strays.length === 0, strays.slice(0, 3).join(', '))
    report.check('секрет личности лежит в профиле пользователя', fs.existsSync(path.join(DATA, 'pack-a', 'identity.secret')), path.join(DATA, 'pack-a'))
    const secretBytes = fs.existsSync(path.join(DATA, 'pack-a', 'identity.secret')) ? fs.readFileSync(path.join(DATA, 'pack-a', 'identity.secret')) : Buffer.alloc(0)
    report.check('в файле секрета нет открытого текста', secretBytes.length > 0 && !secretBytes.toString('latin1').includes('mnemonic'))
    report.check('в папку приложения данные не пишутся', !fs.existsSync(path.join(APP_DIR, 'resources', 'kot', '.data')))
    // Лицензии велят отдавать их текст вместе с программой. У библиотеки он лежит в её папке, а если автор его туда не
    // положил — у нас: renderer/public/licenses/<имя библиотеки>.txt
    const kot = path.join(APP_DIR, 'resources', 'kot')
    const libraries = librariesIn(path.join(kot, 'node_modules'))
    const silent = libraries.filter(({ name, dir }) => !fs.readdirSync(dir).some((file) => /^(licen[cs]e|copying)(\.|$)/i.test(file)) && !fs.existsSync(path.join(kot, 'renderer', 'dist', 'licenses', name.replace('/', '-') + '.txt')))
    report.check('у каждой библиотеки в сборке есть текст лицензии', libraries.length > 0 && silent.length === 0, silent.length === 0 ? 'библиотек: ' + libraries.length : 'нет у ' + silent.map(({ name }) => name).join(', '))

    // ---------------------------------------------------------------
    report.step('3. Второй экземпляр со своим именем и своей папкой данных')
    let b = await launch('pack-b')
    await b.click('setup-create')
    const addressB = await b.address().catch(() => '')
    report.check('у второго экземпляра своя личность', addressB.length === 52 && addressB !== addressA, addressB)

    // ---------------------------------------------------------------
    report.step('4. Б создаёт чат с адресом А, А входит по приглашению')
    await b.menu('new-chat-button')
    await b.type('new-chat-address', addressA)
    await b.click('new-chat-submit')
    const invite = await b.text('invite-text')
    report.check('окно Б показало приглашение из 104 знаков', invite.length === 104)
    await b.click('dialog-close')
    await a.menu('join-button')
    await a.type('join-invite', invite)
    await a.click('join-submit')
    const joined = await a.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'вход А в чат', 60000).catch(() => false)
    report.check('А нашёл Б через Hyperswarm и вошёл в чат', joined === true)

    // ---------------------------------------------------------------
    report.step('5. Сообщения в обе стороны, имя')
    await a.send('Привет из собранного приложения 👋')
    const atB = await b.waitMessage('Привет из собранного приложения 👋')
    report.check('сообщение А нарисовано в ленте Б как чужое', atB !== null && atB.mine === false)
    await b.send('Получил. Это Б.')
    const atA = await a.waitMessage('Получил. Это Б.')
    report.check('сообщение Б нарисовано в ленте А как чужое', atA !== null && atA.mine === false)
    const fixedA = await a.waitMessage('Привет из собранного приложения 👋', { fixed: true })
    const fixedB = await b.waitMessage('Получил. Это Б.', { fixed: true })
    report.check('оба сообщения закреплены (у своих стоит ✓✓)', fixedA !== null && fixedB !== null)

    await a.menu('my-name-button')
    await a.type('my-name-input', 'Алиса')
    await a.saveName()
    const named = await b
      .waitFor(`(() => { const el = document.querySelector('[data-testid="chat-item"]'); return !!el && el.dataset.title === 'Алиса' })()`, 'имя А в списке чатов Б', 40000)
      .catch(() => false)
    report.check('А назвал себя, имя дошло до списка чатов Б', named === true)

    // Звонок: в собранном приложении свои пути к файлам и свой набор модулей
    for (const app of [a, b]) {
      await app.eval(`(() => {
        const Real = window.RTCPeerConnection
        window.RTCPeerConnection = class extends Real {
          constructor(...args) {
            super(...args)
            window.callLine = this
          }
        }
      })()`)
    }
    const panel = (name, value) => `(${q('call-panel')} || { dataset: {} }).dataset.${name} === '${value}'`
    await a.click('call-button')
    const rang = await b.waitFor(panel('stage', 'incoming'), 'у Б звонит').catch(() => false)
    report.check('А звонит, у Б плашка звонка', rang === true)
    await b.click('call-accept')
    const talk = []
    for (const app of [a, b]) talk.push(await app.waitFor(panel('line', 'talking'), 'разговор').catch(() => false))
    await sleep(2000)
    const energy = []
    for (const app of [a, b]) {
      energy.push(await app.eval(`window.callLine.getStats().then((stats) => [...stats.values()].filter((x) => x.type === 'inbound-rtp').reduce((sum, x) => sum + x.totalAudioEnergy, 0))`))
    }
    report.check('разговор идёт, звук дошёл в обе стороны', talk.every((x) => x === true) && energy.every((x) => x > 0), 'энергия ' + energy.map((x) => x.toFixed(3)).join(' и '))
    await b.click('call-end')
    const hung = await a.waitFor(panel('reason', 'hangup'), 'звонок окончен').catch(() => false)
    report.check('Б положил трубку, у А звонок окончен', hung === true)

    const checkShot = (text, shot) => report.check(text, shot !== null && shot.bytes > 20000, shot === null ? 'страница снимок не отдала' : shot.bytes + ' байт')
    if (!show) report.note('снимки не сняты: окна скрыты. С флагом --show окна показываются и снимаются')

    // ---------------------------------------------------------------
    report.step('6. Выход и перезапуск: переписка читается с диска')
    const codeA = await stop(a)
    if (show) checkShot('снимок окна Б снят', await b.shot(path.join(SHOTS, 'b-chat.png')))
    const codeB = await stop(b)
    report.check('оба экземпляра закрылись сами, код выхода 0', codeA === 0 && codeB === 0, 'А: ' + codeA + ', Б: ' + codeB)
    a = await launch('pack-a')
    const addressAgain = await a.address().catch(() => '')
    report.check('адрес после перезапуска тот же', addressAgain === addressA)
    await a.click('chat-item')
    const restored = await a.waitMessage('Получил. Это Б.')
    const feed = (await a.messages()).map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
    report.check('лента после перезапуска на месте', restored !== null && feed.length === 2, feed.join('  /  '))
    if (show) {
      checkShot('снимок окна А снят', await a.shot(path.join(SHOTS, 'a-chat.png')))
      await a.openMenu()
      checkShot('снимок окна А с открытым меню снят', await a.shot(path.join(SHOTS, 'a-menu.png')))
      await a.closeMenu()
    }
    const codeAgain = await stop(a)
    report.check('экземпляр закрылся сам, код выхода 0', codeAgain === 0, 'код ' + codeAgain)

    // ---------------------------------------------------------------
    report.step('7. Данные на диске зашифрованы, код-пароль работает')
    const filesOf = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesOf(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    const dataFiles = filesOf(path.join(DATA, 'pack-a'))
    const open = ['Получил. Это Б.', 'encryptionKey', addressB].filter((text) => dataFiles.some((file) => fs.readFileSync(file).includes(text)))
    report.check('в папке данных нет ни сообщений, ни ключей, ни адреса собеседника', dataFiles.length > 20 && open.length === 0, 'файлов ' + dataFiles.length + (open.length > 0 ? ', нашлось: ' + open.join(', ') : ''))

    // Страница при блокировке загружается заново: запрос, попавший на это время, повторяем
    const lockShown = async (instance) => {
      for (let i = 0; i < 100; i++) {
        const shown = await Promise.race([instance.has('unlock-input').catch(() => false), sleep(1000).then(() => false)])
        if (shown) return true
        await sleep(100)
      }
      return false
    }
    a = await launch('pack-a')
    await a.menu('passcode-button')
    if (forced) report.note('связки ключей в системе нет: код-пароль задан при первом запуске')
    else {
      await a.type('passcode-new', CODE)
      await a.type('passcode-repeat', CODE)
      await a.click('passcode-submit')
    }
    await a.waitFor(`!!${q('passcode-on')}`, 'код включён')
    await a.click('dialog-close')
    await a.click('lock-button')
    report.check('код-пароль задан, «Заблокировать» закрывает окно', (await lockShown(a)) && !(await a.has('app')))
    if (show) checkShot('снимок экрана блокировки снят', await a.shot(path.join(SHOTS, 'a-locked.png')))
    await stop(a)
    a = await launch('pack-a', { unlock: false })
    report.check('после перезапуска приложение спрашивает код', await lockShown(a))
    await unlockWith(a, 'кот 2581')
    const wrong = await a.waitFor(`(${q('unlock-error')} || {}).textContent`, 'отказ на неверный код').catch(() => '')
    report.check('неверный код не подходит', wrong === 'Неверный код-пароль', wrong)
    await unlockWith(a, CODE)
    await a.waitFor(`!!${q('app')}`, 'приложение открылось', 60000)
    await a.click('chat-item')
    report.check('верный код открывает переписку', (await a.waitMessage('Получил. Это Б.')) !== null)
    await stop(a)

    // ---------------------------------------------------------------
    report.step('8. После выхода ничего не осталось')
    await sleep(1500)
    const left = processesIn(APP_DIR).filter((p) => !before.has(p.pid))
    report.check('процессов приложения не осталось', left.length === 0, left.map((p) => p.name + ' ' + p.pid).join(', '))
    report.check('ошибок в окнах не было', errors.length === 0, errors.join(' | '))
  } catch (err) {
    report.check('проверка дошла до конца', false, err.message)
    for (const instance of running) {
      report.note('вывод ' + instance.name + ': ' + instance.lines.join('').trim().split(/\r?\n/).slice(-6).join(' / '))
    }
  } finally {
    clearTimeout(killer)
    for (const instance of [...running]) await instance.quit(10000)
    if (testnet !== null) await testnet.destroy()
    cleanData()
  }

  const failed = report.finish()
  process.exit(failed === 0 ? 0 : 1)
}

main()
