// Собранное приложение, запущенное проверкой, и управление его окном. Общая часть для packtest и updatetest.
//
// Собранное приложение команд самопроверки не принимает (см. electron/main.js), поэтому окном управляют
// через порт отладки Chromium: его открывает флаг --remote-debugging-port.
const { spawn, spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const net = require('net')
const { sleep } = require('../test/helpers')
const { linux, dataHome } = require('../electron/linux')
const { productName } = require('../package.json')

// Чем сборка для этой системы отличается: где лежит, как называется программа и какой переменной ей можно
// подставить другое место для данных
const SYSTEM = linux
  ? { built: path.join(__dirname, '..', 'out', productName + '-linux-x64'), exe: productName, dataVar: 'XDG_DATA_HOME', dataHome }
  : { built: path.join(__dirname, '..', 'out', productName + '-win32-x64'), exe: productName + '.exe', dataVar: 'LOCALAPPDATA', dataHome: () => process.env.LOCALAPPDATA || '' }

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

// Процессы, запущенные из папки dir: { name, pid, file, core }. Чужие процессы с тем же именем
// (например, Kot.exe из другой папки) сюда не попадают: отбор идёт по пути к файлу.
// core — это процесс ядра: utilityProcess Electron (worker/main.js), у него в командной строке
// --utility-sub-type=node.mojom.NodeService
function processesIn(dir) {
  if (linux) return processesOfLinux(dir + path.sep)
  const script =
    'Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:PACK_DIR, [StringComparison]::OrdinalIgnoreCase) } | ' +
    "ForEach-Object { $_.Name + '|' + $_.ProcessId + '|' + $_.ExecutablePath + '|' + ($_.CommandLine -like '*node.mojom.NodeService*') }"
  const out = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, PACK_DIR: dir + path.sep },
    encoding: 'utf8'
  })
  return String(out.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, pid, file, core] = line.split('|')
      return { name, pid: Number(pid), file, core: core === 'True' }
    })
}

function processesOfLinux(dir) {
  const found = []
  for (const pid of fs.readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    try {
      const file = fs.readlinkSync('/proc/' + pid + '/exe')
      if (file.startsWith(dir)) found.push({ name: path.basename(file), pid: Number(pid), file, core: fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').includes('node.mojom.NodeService') })
    } catch {}
  }
  return found
}

// Один запущенный экземпляр собранного приложения и управление его окном
class Packed {
  // name   имя экземпляра (--name); port — порт отладки, через который управляют окном
  // exe    путь к Kot.exe; args — ещё параметры запуска; env — ещё переменные окружения
  // show   показывать окно
  constructor(name, port, { exe, args = [], env = {}, show = false }) {
    this.name = name
    this.port = port
    this.errors = []
    this.lines = []
    this.pending = new Map()
    this.nextId = 1
    this.socket = null

    const environment = { ...process.env, ...env }
    delete environment.ELECTRON_RUN_AS_NODE
    // В звонке вместо микрофона тестовый сигнал Chromium, в колонки не выводится ничего
    const sound = ['--use-fake-device-for-media-stream', '--mute-audio']
    const all = ['--name', name, ...(show ? [] : ['--hidden']), ...args, ...sound, '--remote-debugging-port=' + port]
    this.child = spawn(exe, all, { env: environment, stdio: ['ignore', 'pipe', 'pipe'] })
    this.child.stdout.on('data', (data) => this.lines.push(data.toString('utf8')))
    this.child.stderr.on('data', () => {})
    this.exited = new Promise((resolve) => this.child.once('exit', resolve))
    this.child.once('error', (err) => this.errors.push('не запустился: ' + err.message))
  }

  // Ждёт окно приложения и подключается к его странице.
  // restarted — приложение перезапускает себя само: запущенный нами процесс уже вышел, и это не сбой
  async connect({ timeout = 40000, restarted = false } = {}) {
    const started = Date.now()
    let target = null
    while (target === null) {
      if (!restarted && this.child.exitCode !== null) throw new Error(this.name + ': приложение завершилось, код ' + this.child.exitCode)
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

  // Вводит текст в поле так, чтобы React это заметил: через родной сеттер и событие input.
  // Поле сообщения (с 0.20.1) — редактируемый блок со смайликами-картинками: в него текст вставляется,
  // как вставил бы человек из буфера обмена, вместо всего, что там было. Пустая строка — стереть всё
  async type(testId, text) {
    await this.waitFor(`!!${q(testId)}`, 'поле ' + testId)
    // Редактируемый блок, пока поле недоступно (чат ещё не готов), текст не принимает: ждём, когда откроется
    const rich = await this.eval(`!(${q(testId)} instanceof HTMLInputElement || ${q(testId)} instanceof HTMLTextAreaElement)`)
    if (rich) await this.waitFor(`${q(testId)}.isContentEditable`, 'поле ' + testId + ' открыто для ввода')
    await this.eval(`(() => {
      const el = ${q(testId)}
      const text = ${JSON.stringify(text)}
      if (el.isContentEditable) {
        el.focus()
        const range = document.createRange()
        range.selectNodeContents(el)
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        if (text === '') document.execCommand('delete')
        else {
          const transfer = new DataTransfer()
          transfer.setData('text/plain', text)
          el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }))
        }
        return
      }
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text)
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

  // Пункт меню. Имя, устройства и код-пароль с 0.15.0 — разделы окна настроек: открываем его на нужном.
  // update-section — раздел «Обновление» (с 0.17.0)
  async menu(testId) {
    await this.openMenu()
    const section = { 'my-name-button': 'profile', 'my-address': 'profile', 'devices-button': 'devices', 'passcode-button': 'passcode', 'update-section': 'update' }[testId]
    if (section === undefined) return this.click(testId)
    await this.click('settings-button')
    await this.waitFor(`!!document.querySelector('[data-testid="settings-tab"][data-section="${section}"]')`, 'раздел настроек ' + section)
    await this.eval(`document.querySelector('[data-testid="settings-tab"][data-section="${section}"]').click()`)
    await this.waitFor(`(${q('settings')} || { dataset: {} }).dataset.section === '${section}'`, 'раздел настроек ' + section)
  }

  // Сохранить имя в настройках и закрыть их
  async saveName() {
    await this.click('my-name-submit')
    await this.waitFor(`!!${q('my-name-saved')}`, 'имя записано')
    await this.click('dialog-close')
    await this.waitFor(`!${q('dialog')}`, 'настройки закрыты')
  }

  // Адрес целиком показан в настройках, в разделе «Профиль». Пока профиль не загружен, его там нет: ждём
  async address() {
    await this.menu('my-address')
    const address = await this.waitFor(`(() => { const t = (${q('my-address')} || {}).textContent || ''; return t.length === 52 && t })()`, 'адрес в профиле', 60000)
    await this.click('dialog-close')
    await this.waitFor(`!${q('dialog')}`, 'настройки закрыты')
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

  // Снимок окна в файл. Возвращает размер файла или null, если страница снимок не отдала
  async shot(file) {
    // Меню и окна поверх страницы выезжают с анимацией: ждём, пока страница нарисует то, что в ней сейчас есть
    await Promise.race([this.eval('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))'), sleep(3000)])
    await sleep(600)
    const taken = await Promise.race([this.command('Page.captureScreenshot', { format: 'png' }).catch(() => null), sleep(15000).then(() => null)])
    if (taken === null) return null
    fs.writeFileSync(file, Buffer.from(taken.data, 'base64'))
    return { file, bytes: fs.statSync(file).size }
  }

  // Закрывает окно из страницы: приложение само закрывает хранилища и выходит. Это не крестик: window.close()
  // Electron выполняет сразу, поэтому Kot выходит, даже если у него есть трей (с 0.14.0 крестик прячет туда).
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

module.exports = { Packed, processesIn, freePort, q, SYSTEM }
