// Проверка собранного приложения: того, что получит человек, а не кода из папки проекта.
//
// Запускает два экземпляра Kot.exe и проходит в их окнах путь «личность → чат → сообщение → звонок → код-пароль».
// Собранное приложение команд самопроверки не принимает (см. electron/main.js), поэтому окном здесь
// управляют через порт отладки Chromium: его открывает флаг --remote-debugging-port.
// Кнопки нажимаются и поля заполняются в настоящей странице; результат читается из неё же.
//
// Запуск: npm run packtest                       папка после npm run package: out/Kot-win32-x64
//   npm run packtest -- --exe "<Kot.exe>"        другой экземпляр: установленный или распакованный из zip
//   npm run packtest -- --public                 через общую сеть Holepunch, а не местные узлы DHT
//   npm run packtest -- --show                   показывать окна и снимать их (по умолчанию скрыты)
//
// Скрытое окно кадров не рисует, и снимок через порт отладки с него не получить. Поэтому снимки
// (.data/packtest/) делаются только с флагом --show, и только когда на экране одно окно приложения:
// окно, целиком закрытое другим, тоже не рисуется.
//
// Данные экземпляров проверки лежат там же, где у установленного приложения:
// %LOCALAPPDATA%\kot-data\pack-a и pack-b. Проверка удаляет их до и после себя.
// Данные обычного экземпляра (папка «a» рядом с ними) она не трогает.
require('../core/guard')
const { spawn, spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const net = require('net')
const createTestnet = require('hyperdht/testnet')
const { createReport, sleep } = require('../test/helpers')
const pkg = require('../package.json')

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
const EXE = path.resolve(option('--exe') || path.join(ROOT, 'out', pkg.productName + '-win32-x64', pkg.productName + '.exe'))
const APP_DIR = path.dirname(EXE)
// Сюда пишет собранное приложение: та же папка, что в electron/main.js
const DATA = path.join(process.env.LOCALAPPDATA || '', 'kot-data')

const q = (testId) => `document.querySelector('[data-testid="${testId}"]')`

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

// Процессы, запущенные из папки приложения: «имя|номер|путь». Чужие процессы с тем же именем
// (например, bare.exe другой программы) сюда не попадают: отбор идёт по пути к файлу
function appProcesses() {
  const script =
    'Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:PACK_DIR, [StringComparison]::OrdinalIgnoreCase) } | ' +
    "ForEach-Object { $_.Name + '|' + $_.ProcessId + '|' + $_.ExecutablePath }"
  const out = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, PACK_DIR: APP_DIR + path.sep },
    encoding: 'utf8'
  })
  return String(out.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, pid, file] = line.split('|')
      return { name, pid: Number(pid), file }
    })
}

function cleanData() {
  for (const name of NAMES) fs.rmSync(path.join(DATA, name), { recursive: true, force: true })
  // Общую папку убираем, только если в ней ничего не осталось: там могут лежать данные обычного экземпляра
  try {
    fs.rmdirSync(DATA)
  } catch {}
}

// Один запущенный экземпляр собранного приложения и управление его окном
class Packed {
  constructor(name, port, extra) {
    this.name = name
    this.port = port
    this.errors = []
    this.lines = []
    this.pending = new Map()
    this.nextId = 1
    this.socket = null

    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    // В звонке вместо микрофона тестовый сигнал Chromium, в колонки не выводится ничего
    const sound = ['--use-fake-device-for-media-stream', '--mute-audio']
    const args = ['--name', name, ...(show ? [] : ['--hidden']), ...extra, ...sound, '--remote-debugging-port=' + port]
    this.child = spawn(EXE, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    this.child.stdout.on('data', (data) => this.lines.push(data.toString('utf8')))
    this.child.stderr.on('data', () => {})
    this.exited = new Promise((resolve) => this.child.once('exit', resolve))
    this.child.once('error', (err) => this.errors.push('не запустился: ' + err.message))
  }

  // Ждёт окно приложения и подключается к его странице
  async connect(timeout = 40000) {
    const started = Date.now()
    let target = null
    while (target === null) {
      if (this.child.exitCode !== null) throw new Error(this.name + ': приложение завершилось, код ' + this.child.exitCode)
      if (Date.now() - started > timeout) throw new Error(this.name + ': окно не появилось за ' + timeout / 1000 + ' с')
      try {
        const list = await (await fetch('http://127.0.0.1:' + this.port + '/json/list')).json()
        target = list.find((t) => t.type === 'page' && t.url.endsWith('/renderer/dist/index.html')) || null
      } catch {}
      if (target === null) await sleep(200)
    }
    this.url = target.url
    await new Promise((resolve, reject) => {
      this.socket = new WebSocket(target.webSocketDebuggerUrl)
      this.socket.addEventListener('open', resolve)
      this.socket.addEventListener('error', () => reject(new Error(this.name + ': порт отладки не принял соединение')))
      this.socket.addEventListener('message', (evt) => this.onMessage(JSON.parse(evt.data)))
      this.socket.addEventListener('close', () => {
        for (const request of this.pending.values()) request.reject(new Error(this.name + ': окно закрылось'))
        this.pending.clear()
      })
    })
    await this.command('Runtime.enable')
  }

  onMessage(message) {
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails
      this.errors.push((details.exception && details.exception.description) || details.text)
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      this.errors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '))
    }
    const request = this.pending.get(message.id)
    if (!request) return
    this.pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error.message))
    else request.resolve(message.result)
  }

  command(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  // Выполняет код в странице окна
  async eval(code) {
    const result = await this.command('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) {
      const details = result.exceptionDetails
      throw new Error(this.name + ': ' + ((details.exception && details.exception.description) || details.text))
    }
    return result.result.value
  }

  // Ждёт, пока выражение в странице станет истинным, и возвращает его значение
  async waitFor(code, what, timeout = 30000) {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const value = await this.eval(code)
      if (value) return value
      await sleep(150)
    }
    throw new Error(this.name + ': не дождались — ' + what)
  }

  async click(testId) {
    await this.waitFor(`(() => { const el = ${q(testId)}; return !!el && !el.disabled })()`, 'кнопка ' + testId)
    await this.eval(`${q(testId)}.click()`)
  }

  // Вводит текст в поле так, чтобы React это заметил: через родной сеттер и событие input
  async type(testId, text) {
    await this.waitFor(`!!${q(testId)}`, 'поле ' + testId)
    await this.eval(`(() => {
      const el = ${q(testId)}
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(text)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }

  text(testId) {
    return this.waitFor(`(${q(testId)} || {}).textContent`, 'текст ' + testId)
  }

  has(testId) {
    return this.eval(`!!${q(testId)}`)
  }

  async openMenu() {
    if (await this.has('menu')) return
    await this.click('menu-button')
    await this.waitFor(`!!${q('menu')}`, 'меню открыто')
  }

  async closeMenu() {
    if (!(await this.has('menu'))) return
    await this.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await this.waitFor(`!${q('menu')}`, 'меню закрыто')
  }

  async menu(testId) {
    await this.openMenu()
    await this.click(testId)
  }

  // Адрес лежит в меню. Пока профиль не загружен, на его месте стоит многоточие: ждём сам адрес
  async address() {
    await this.openMenu()
    const address = await this.waitFor(`(() => { const t = (${q('my-address')} || {}).textContent || ''; return t.length === 52 && t })()`, 'адрес в меню', 60000)
    await this.closeMenu()
    return address
  }

  messages() {
    return this.eval(`[...document.querySelectorAll('[data-testid="message"]')].map((el) => ({
      text: el.querySelector('[data-testid="message-text"]').textContent,
      mine: el.dataset.mine === 'true',
      fixed: el.dataset.fixed === 'true'
    }))`)
  }

  // Ждёт, пока в ленте будет нарисовано сообщение с таким текстом
  async waitMessage(text, { fixed = false } = {}, timeout = 40000) {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const found = (await this.messages()).find((m) => m.text === text)
      if (found && (!fixed || found.fixed)) return found
      await sleep(150)
    }
    return null
  }

  async send(text) {
    await this.type('composer-input', text)
    await this.click('composer-send')
  }

  // Снимок окна. Возвращает размер файла или null, если страница снимок не отдала
  async shot(name) {
    const file = path.join(SHOTS, name + '.png')
    // Меню и окна поверх страницы выезжают с анимацией: ждём, пока страница нарисует то, что в ней сейчас есть
    await Promise.race([this.eval('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))'), sleep(3000)])
    await sleep(600)
    const taken = await Promise.race([this.command('Page.captureScreenshot', { format: 'png' }).catch(() => null), sleep(15000).then(() => null)])
    if (taken === null) return null
    fs.writeFileSync(file, Buffer.from(taken.data, 'base64'))
    return { file, bytes: fs.statSync(file).size }
  }

  // Закрывает окно так же, как человек крестиком: приложение само закрывает хранилища и выходит.
  // Возвращает код выхода или null, если приложение не вышло и его пришлось остановить
  async quit(timeout = 25000) {
    if (this.child.exitCode !== null) return this.child.exitCode
    if (this.socket !== null && this.socket.readyState === 1) {
      this.command('Runtime.evaluate', { expression: 'window.close()' }).catch(() => {})
    }
    const code = await Promise.race([this.exited, sleep(timeout).then(() => 'timeout')])
    if (code !== 'timeout') return code
    this.child.kill()
    await this.exited
    return null
  }
}

async function main() {
  if (process.platform !== 'win32') {
    console.error('Сборка и её проверка сделаны только для Windows.')
    process.exit(2)
  }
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
  const before = new Set(appProcesses().map((p) => p.pid))

  const testnet = usePublic ? null : await createTestnet(3)
  const netArgs = usePublic ? [] : ['--bootstrap', testnet.bootstrap.map((n) => n.host + ':' + n.port).join(',')]
  report.note(usePublic ? 'сеть: общая DHT Holepunch' : 'сеть: местные узлы DHT, интернет не нужен')

  const running = new Set()
  const launch = async (name) => {
    const instance = new Packed(name, await freePort(), netArgs)
    running.add(instance)
    instance.exited.then(() => running.delete(instance))
    await instance.connect()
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
    const inside = opened.toLowerCase().replace(/\\/g, '/').includes(APP_DIR.toLowerCase().replace(/\\/g, '/') + '/resources/app/renderer/dist/index.html')
    report.check('окно открыло страницу из папки приложения', inside, opened)
    const agent = await a.eval('navigator.userAgent')
    report.check('это Electron', / Electron\/\d+/.test(agent), (agent.match(/Electron\/[\d.]+/) || [''])[0])
    report.check('личности на устройстве нет: окно предлагает создать её', (await a.waitFor(`!!${q('setup-create')}`, 'первый запуск').catch(() => false)) === true)

    // ---------------------------------------------------------------
    report.step('2. Создаётся личность: ядро работает в процессе Bare из папки приложения')
    await a.click('setup-create')
    const addressA = await a.address().catch(() => '')
    report.check('в меню показан адрес из 52 знаков', addressA.length === 52, addressA)
    const procs = appProcesses().filter((p) => !before.has(p.pid))
    const bare = procs.filter((p) => p.name.toLowerCase() === 'bare.exe')
    report.check('ядро запущено: процесс bare.exe из папки приложения', bare.length === 1, bare.map((p) => path.relative(APP_DIR, p.file)).join(', '))
    report.check('секрет личности лежит в профиле пользователя', fs.existsSync(path.join(DATA, 'pack-a', 'identity.secret')), path.join(DATA, 'pack-a'))
    const secretBytes = fs.existsSync(path.join(DATA, 'pack-a', 'identity.secret')) ? fs.readFileSync(path.join(DATA, 'pack-a', 'identity.secret')) : Buffer.alloc(0)
    report.check('в файле секрета нет открытого текста', secretBytes.length > 0 && !secretBytes.toString('latin1').includes('mnemonic'))
    report.check('в папку приложения данные не пишутся', !fs.existsSync(path.join(APP_DIR, 'resources', 'app', '.data')))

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
    await a.click('my-name-submit')
    await a.closeMenu()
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
    if (show) checkShot('снимок окна Б снят', await b.shot('b-chat'))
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
      checkShot('снимок окна А снят', await a.shot('a-chat'))
      await a.openMenu()
      checkShot('снимок окна А с открытым меню снят', await a.shot('a-menu'))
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
    await a.type('passcode-new', 'кот 2580')
    await a.type('passcode-repeat', 'кот 2580')
    await a.click('passcode-submit')
    await a.waitFor(`!!${q('passcode-on')}`, 'код включён')
    await a.click('dialog-close')
    await a.click('lock-button')
    report.check('код-пароль задан, «Заблокировать» закрывает окно', (await lockShown(a)) && !(await a.has('app')))
    if (show) checkShot('снимок экрана блокировки снят', await a.shot('a-locked'))
    await stop(a)
    a = await launch('pack-a')
    report.check('после перезапуска приложение спрашивает код', await lockShown(a))
    await a.type('unlock-input', 'кот 2581')
    await a.click('unlock-submit')
    const wrong = await a.waitFor(`(${q('unlock-error')} || {}).textContent`, 'отказ на неверный код').catch(() => '')
    report.check('неверный код не подходит', wrong === 'Неверный код-пароль', wrong)
    await a.type('unlock-input', 'кот 2580')
    await a.click('unlock-submit')
    await a.waitFor(`!!${q('app')}`, 'приложение открылось', 60000)
    await a.click('chat-item')
    report.check('верный код открывает переписку', (await a.waitMessage('Получил. Это Б.')) !== null)
    await stop(a)

    // ---------------------------------------------------------------
    report.step('8. После выхода ничего не осталось')
    await sleep(1500)
    const left = appProcesses().filter((p) => !before.has(p.pid))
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
