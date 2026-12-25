// Стенд сверки окна: съёмка одной сцены в одном окне.
// Сборка окна открывается в скрытом окне Electron с настоящим electron/preload.js, а вместо ядра и главного процесса
// ей отвечает core.js: данные сцен выдуманы (scenes.js) и одинаковы для обоих окон. Страница доводится до нужного
// состояния шагами сцены; затем берутся снимок, сведения о странице и запись её запросов к ядру.
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron')
const path = require('path')
const fs = require('fs')
const { ROOT } = require('./args')
const { base, NOW } = require('./scenes')
const { clock, until } = require('../clock')
const { CHANNELS, NAMES, SINGLE, Unknown, answer, nameOf } = require('./core')
const { NOISE } = require('./compare')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// В сценах со звонком окно играет мелодию: в колонки она не идёт
app.commandLine.appendSwitch('mute-audio')
// Вместо камер и микрофонов этого компьютера у страницы подставные, встроенные в Chromium: сцена, которая забыла
// подставить свои, настоящих не включит, и от компьютера снимки не зависят
app.commandLine.appendSwitch('use-fake-device-for-media-stream')

// Что известно о каждом окне, по номеру его страницы: state — состояние подставного ядра, calls — что окно спрашивало,
// problems — из-за чего сцена не прошла
const windows = new Map()
// Запросы, на которые подставное ядро нарочно не отвечает. Их надо держать: забытый запрос сборщик мусора
// убирает, и Electron сам отвечает окну отказом «reply was never sent» — на экране запуска появляется ошибка
const hanging = []

// Кадр одного цвета: скрытое окно изредка отдаёт пустой белый кадр
function isBlank(data) {
  for (let i = 4 * 97; i + 2 < data.length; i += 4 * 97) {
    if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) return false
  }
  return true
}

// Два кадра одного окна совпали (с поправкой на шум съёмки, как при сравнении снимков)
function sameFrame(a, b) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const delta = a[i] - b[i]
    if (delta > NOISE || delta < -NOISE) return false
  }
  return true
}

// Каждое обращение окна к главному процессу записывается: по записи видно, те же ли запросы и в том же ли порядке
// шлёт прежнее и новое окно. Длинные значения (картинка строкой base64) обрезаются
const brief = (value) => {
  const text = value === undefined ? '' : JSON.stringify(value)
  return text.length > 300 ? text.slice(0, 300) + '… всего ' + text.length : text
}
// Записывает обращение и отдаёт, что известно об окне. Окно уже закрыто — ничего
const note = (evt, line) => {
  const window = windows.get(evt.sender.id)
  if (window) window.calls.push(line.trim())
  return window
}

for (const channel of Object.keys(CHANNELS)) {
  ipcMain.handle(channel, (evt, action, payload) => {
    const name = nameOf(channel, String(action))
    const window = note(evt, name + ' ' + brief(payload))
    if (!window) return { ok: false, error: 'Окно закрыто' }
    const { state, problems } = window
    // slow: на этот запрос ответа ещё нет — окно показывает ожидание. hang: главный процесс молчит с самого начала
    if (state.slow[name] || (channel === 'setup' && state.hang)) return new Promise((resolve) => hanging.push([evt, resolve]))
    try {
      return { ok: true, result: answer(state, channel, String(action), payload) }
    } catch (err) {
      // Окно просит то, чего стенд не знает. Прежнее и новое ответят на отказ одинаково, и снимки совпадут,
      // поэтому сцену останавливает сам отказ
      if (err instanceof Unknown) problems.push('стенд отстал от окна. ' + err.message + ': ответ на неё добавить в core.js')
      return { ok: false, error: err.message }
    }
  })
}
ipcMain.handle('info', (evt) => {
  const window = note(evt, 'info')
  return window && SINGLE.info(window.state)
})
// Настоящего диска и буфера обмена стенд не касается: путь к файлу и текст только записываются
ipcMain.handle('files-offer', (evt, where) => {
  const window = note(evt, 'files-offer ' + path.basename(String(where)))
  return { ok: true, result: window ? SINGLE['files-offer'](window.state) : null }
})
// Язык страница спрашивает до своей первой строки и ждёт ответа. Прежние сборки окна о нём не знают, поэтому в записи его нет
ipcMain.on('language', (evt) => {
  evt.returnValue = SINGLE.language(windows.get(evt.sender.id).state)
})
ipcMain.handle('language', (evt, choice) => {
  const window = note(evt, 'language ' + brief(choice))
  return { ok: true, result: window ? SINGLE.language(window.state) : null }
})
ipcMain.handle('copy', (evt, text) => void note(evt, 'copy ' + brief(text)))
ipcMain.on('unread', (evt, count, quiet) => note(evt, 'unread ' + brief([count, quiet])))

// Помощники для шагов сцены: ставятся на страницу под именем t.
// Последняя строка — про прокрутку. Событие прокрутки страница получает, только когда окно рисует кадр, а скрытое
// окно рисует их не всегда: сразу после открытия рисует, потом перестаёт. От этого зависело, что страница сделает
// раньше — отметит сообщения прочитанными или запросит картинки, и одна и та же сборка от съёмки к съёмке вела
// себя по-разному. Поэтому события прокрутки от самого окна до страницы не доходят, а о прокрутке ей сообщает
// шаг сцены (scrolled в scenes.js): его событие создано страницей, и оно проходит
const HELPERS = `window.t = {
  q(id, n = 0) {
    const found = document.querySelectorAll('[data-testid="' + id + '"]')
    if (!found[n]) throw new Error('нет элемента ' + id + '[' + n + ']')
    return found[n]
  },
  click(id, n = 0) { this.q(id, n).click() },
  async wait(id) {
    for (let i = 0; i < 100; i++) {
      if (document.querySelector('[data-testid="' + id + '"]')) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error('не дождались ' + id)
  },
  type(id, text, n = 0) {
    const el = this.q(id, n)
    // Поле сообщения — не textarea, а поле с картинками смайликов (shared/emoji): текст в него вставляют
    if (el.isContentEditable) {
      el.focus()
      const range = document.createRange()
      range.selectNodeContents(el)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      if (text === '') return void document.execCommand('delete')
      const data = new DataTransfer()
      data.setData('text/plain', text)
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      return
    }
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
}
window.addEventListener('scroll', (evt) => { if (evt.isTrusted) evt.stopImmediatePropagation() }, true)
true`

// Что на странице, кроме точек снимка: по этому видно, чем окна различаются
const FACTS = `(() => {
  const feed = document.querySelector('[data-testid="feed"]')
  const size = (el) => (el ? Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height) : null)
  // Чего на снимке не видно: подсказки при наведении, подписи для чтения с экрана, подсказки в пустых полях
  const attrs = {}
  for (const name of ['title', 'aria-label', 'placeholder', 'alt']) {
    attrs[name] = Array.from(document.querySelectorAll('[' + name + ']')).map((el) => el.getAttribute(name))
  }
  // Вид указателя мыши: где он меняется (у кнопки — рука, у картинки — лупа). На снимке указателя нет
  const label = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.innerText || el.tagName).replace(/\\s+/g, ' ').trim().slice(0, 30)
  const cursors = []
  for (const el of document.querySelectorAll('body *')) {
    const own = getComputedStyle(el).cursor
    if (own !== getComputedStyle(el.parentElement).cursor) cursors.push(own + ': ' + label(el))
  }
  cursors.sort()
  // Где стоит ввод с клавиатуры: по этому видно, тот ли элемент получает его сам и по клавише Tab
  const active = document.activeElement
  const focus = !active || active === document.body
    ? null
    : active.tagName + ': ' + (active.getAttribute('aria-label') || active.getAttribute('title') || active.getAttribute('placeholder') || active.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 40)
  return {
    feed: feed ? { scrollTop: Math.round(feed.scrollTop), scrollHeight: feed.scrollHeight, clientHeight: feed.clientHeight } : null,
    dialog: size(document.querySelector('[data-testid="dialog"]')),
    text: document.body.innerText.replace(/\\s+/g, ' ').trim(),
    attrs,
    cursors,
    focus,
    // Рамка у элемента с вводом, как её задают стили. Скрытое окно рамку, которую браузер рисует сам, на снимке не показывает
    outline: !active || active === document.body ? null : getComputedStyle(active).outlineStyle + ' ' + getComputedStyle(active).outlineWidth + ' ' + getComputedStyle(active).outlineOffset,
    focusVisible: !active || active === document.body ? null : active.matches(':focus-visible'),
    // Сколько на странице того, что нажимается и во что вводят
    controls: {
      button: document.querySelectorAll('button').length,
      input: document.querySelectorAll('input').length,
      textarea: document.querySelectorAll('textarea').length,
      a: document.querySelectorAll('a').length,
      disabled: document.querySelectorAll(':disabled').length
    }
  }
})()`

// Снимает сцену в окне со сборкой index (путь к её index.html) и кладёт снимок в файл target.
// side — old или new: какое это из двух окон сцены. Возвращает запись о сцене для facts.json
// Окно потянули за край: страница стала больше окна, а Kot занимает в ней прежнее место (electron/edge.js). Говорит
// странице то же, что и главный процесс. Возвращает ту часть страницы, которую видит человек
async function pullEdge(win) {
  // Размер страницы в точках экрана: у окна спрашивать нельзя, оно отвечает округлённо
  const { width, height } = (await win.webContents.capturePage(undefined, { stayHidden: true })).getSize()
  const scale = await win.webContents.executeJavaScript('devicePixelRatio')
  const large = win.getContentSize().map((one, i) => one + [400, 300][i])
  // take: который это раз, размер Kot, размер страницы и такт монитора — как в electron/edge.js
  win.webContents.send('edge', 'take', 1, [width, height], large.map((one) => Math.round(one * scale)), 1000 / 60)
  await sleep(100)
  win.setContentSize(...large)
  await sleep(200)
  return { x: 0, y: 0, width, height }
}

async function shoot(scene, side, index, target, language, edge) {
  const state = base()
  state.language = language
  state.shift = until(scene.day || NOW)
  if (scene.state) scene.state(state)
  const calls = []
  const problems = []
  // Опечатка в имени запроса: отказ или ожидание, задуманные сценой, не случились бы, а сцена прошла бы
  for (const name of Object.keys({ ...state.fail, ...state.slow })) {
    if (!NAMES.includes(name)) problems.push('в fail или slow сцены запрос, которого нет: ' + name)
  }
  nativeTheme.themeSource = scene.theme || 'light'
  const [width, height] = scene.size || [1040, 720]
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'electron', 'preload.js'),
      // Своя память страницы у каждого окна каждой сцены: выбранная тема не переходит из сцены в сцену
      partition: 'parity-' + side + '-' + scene.name,
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false
    }
  })
  windows.set(win.webContents.id, { state, calls, problems })
  win.webContents.on('console-message', (evt) => {
    if (evt.level === 'error') problems.push('ошибка в окне: ' + evt.message)
  })
  const run = (code) => win.webContents.executeJavaScript(code, true)
  try {
    // Часы страницы переставляются раньше, чем выполнится её код. Отладчик на окне, которое ещё ничего не открывало, виснет
    await win.loadURL('about:blank')
    win.webContents.debugger.attach('1.3')
    await win.webContents.debugger.sendCommand('Page.enable')
    await win.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: clock(state.shift) })
    await win.loadFile(index)
    // Как в самопроверке: без анимации (в скрытом окне она застывает на первом кадре); и без мигающей черты ввода
    await win.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }')
    // Скрытое окно ввода не держит, и :focus-visible в нём не срабатывает: рамки у выбранного с клавиатуры на снимке нет.
    // focused — окно считает, что ввод у него
    if (scene.focused === true) await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
    let ready = scene.starting === true
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await run(`document.querySelector('[data-testid="app"], [data-testid="setup"], [data-testid="lock"]') !== null`)
      if (!ready) await sleep(50)
    }
    if (!ready) throw new Error('окно не открылось')
    await run(HELPERS)
    await sleep(250)
    for (const step of scene.steps || []) {
      if (typeof step === 'string') await run(`Promise.resolve((async () => { ${step} })()).then(() => true)`)
      else if (step.event) win.webContents.send('event', step.event)
      else if (step.hover) {
        // Мышь над серединой элемента: так проверяются правила :hover
        const [id, n] = step.hover
        const at = await run(`(() => { const box = t.q(${JSON.stringify(id)}, ${n || 0}).getBoundingClientRect(); return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) } })()`)
        win.webContents.sendInputEvent({ type: 'mouseMove', x: at.x, y: at.y })
      } else if (step.mouse) {
        // Нажатие мышью в точке окна; отрицательное число — отступ от правого или нижнего края
        const size = await run(`({ w: innerWidth, h: innerHeight })`)
        const x = step.mouse[0] < 0 ? size.w + step.mouse[0] : step.mouse[0]
        const y = step.mouse[1] < 0 ? size.h + step.mouse[1] : step.mouse[1]
        win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 })
        win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 })
      } else if (step.key) {
        // Нажатие клавиши, как с клавиатуры: так проверяются переход по Tab и рамка у элемента с вводом
        for (let i = 0; i < (step.times || 1); i++) {
          const modifiers = step.shift ? ['shift'] : []
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: step.key, modifiers })
          // char — ещё и событие «введён знак»: без него Enter в поле не отправляет форму. Клавиатура шлёт оба
          if (step.char) win.webContents.sendInputEvent({ type: 'char', keyCode: step.key, modifiers })
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: step.key, modifiers })
          await sleep(60)
        }
      }
      await sleep(200)
    }
    // Картинки сообщений читаются у ядра и раскодируются не сразу
    await sleep(300)
    await run(`Promise.all(Array.from(document.images).map((img) => img.decode().catch(() => {}))).then(() => true)`)
    await sleep(200)
    // Скрытое окно само кадров не рисует: после прокрутки на снимке остался бы прежний кадр. Просим перерисовать.
    // Снимок берётся, когда два кадра подряд совпали и кадр не пустой: так на снимок не попадает ни прежний,
    // ни недорисованный кадр
    const part = edge ? await pullEdge(win) : undefined
    let image = null
    let before = null
    let shots = 0
    for (let stable = false; !stable && shots < 8; ) {
      win.webContents.invalidate()
      await run(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`)
      await sleep(150)
      image = await win.webContents.capturePage(undefined, { stayHidden: true })
      if (part) image = image.crop(part)
      shots++
      const data = image.toBitmap()
      if (isBlank(data)) before = null
      else if (before !== null && sameFrame(before, data)) stable = true
      else before = data
      if (shots === 8 && !stable) problems.push('кадр не устоялся за 8 снимков')
    }
    fs.writeFileSync(target, image.toPNG())
    return { facts: await run(FACTS), problems, shots, calls: calls.slice() }
  } catch (err) {
    problems.push(err.message)
    // Сцена не снята: снимок от прошлого прогона за нынешний сойти не должен
    fs.rmSync(target, { force: true })
    return { facts: null, problems, calls: calls.slice() }
  } finally {
    windows.delete(win.webContents.id)
    win.destroy()
  }
}

module.exports = { shoot }
