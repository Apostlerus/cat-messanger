// Стенд сверки окна: съёмка одной сцены в одном окне.
// Сборка окна открывается в скрытом окне Electron с настоящим electron/preload.js, а вместо ядра отвечает
// этот файл: данные сцен выдуманы (scenes.js) и одинаковы для обоих окон. Страница доводится до нужного
// состояния шагами сцены; затем берутся снимок, сведения о странице и запись её запросов к ядру.
const { app, BrowserWindow, ipcMain, nativeImage, nativeTheme } = require('electron')
const path = require('path')
const fs = require('fs')
const { ROOT } = require('./args')
const { base } = require('./scenes')
const { NOISE } = require('./compare')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// В сценах со звонком окно играет мелодию: в колонки она не идёт
app.commandLine.appendSwitch('mute-audio')

// Картинка-образец нужного размера: плавный переход цвета, чтобы было видно, как она обрезана
const pictures = new Map()
function pictureData(width, height) {
  const key = width + 'x' + height
  if (!pictures.has(key)) {
    const bitmap = Buffer.alloc(width * height * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4
        // Порядок байтов в точке: синий, зелёный, красный, непрозрачность
        bitmap[i] = Math.round(236 - (150 * y) / height)
        bitmap[i + 1] = Math.round(120 + (60 * x) / width)
        bitmap[i + 2] = Math.round(90 + (120 * x) / width)
        bitmap[i + 3] = 255
      }
    }
    pictures.set(key, nativeImage.createFromBitmap(bitmap, { width, height }).toPNG().toString('base64'))
  }
  return pictures.get(key)
}

// Состояние подставного ядра: своё у каждого окна каждой сцены (по номеру страницы окна)
const states = new Map()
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

// Ответы подставного ядра. Команды те же, что главный процесс пропускает из окна (WINDOW_METHODS
// в electron/main.js): новую команду ядра надо добавить и сюда, иначе окно в сценах получит отказ
function rpc(state, method, params) {
  if (state.fail[method]) throw new Error(state.fail[method])
  if (method === 'profile') return state.profile
  if (method === 'peers') return { count: state.peers }
  if (method === 'chats.list') return state.chats
  if (method === 'chats.invite') return state.invite
  if (method === 'chats.create') return { id: 'c2', invite: state.invite, existing: state.existing === true }
  if (method === 'chats.join') return { id: 'c1', existing: false }
  if (method === 'feed.read') {
    const all = state.feeds[params.id] || []
    const upto = params.before === null || params.before === undefined ? all : all.filter((entry) => entry.pos < params.before)
    return { size: all.length, earlier: upto.length > params.limit, entries: upto.slice(-params.limit) }
  }
  // Поиск по переписке: найденное задаёт сцена, иначе ничего не найдено
  if (method === 'search.messages') return state.found || { total: 0, results: [] }
  if (method === 'picture.read') {
    const entry = (state.feeds[params.id] || []).find((item) => item.pos === params.pos)
    if (!entry || !entry.image || entry.image.state !== 'ready') return null
    return { mime: 'image/png', data: pictureData(entry.image.width, entry.image.height) }
  }
  if (method === 'call.state') return state.call
  if (method === 'call.going') return state.going
  if (method === 'call.reach') return state.reach
  if (method.startsWith('call.')) return null // дальше звонок ведут события сцены
  if (method === 'groups.reach') return state.candidates
  if (method === 'groups.create') return { id: 'c1' }
  if (method.startsWith('groups.')) return null
  if (method === 'devices.list') return state.devices
  if (method === 'devices.attest') return state.attestResponse
  if (['feed.seen', 'msg.send', 'picture.send', 'devices.revoke', 'devices.rename', 'profile.rename', 'contacts.rename', 'chats.rekey'].includes(method)) return null
  throw new Error('Неизвестная команда: ' + method)
}

const reply = (work) => {
  try {
    return { ok: true, result: work() }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

// Каждое обращение окна к главному процессу записывается: по записи видно, те же ли запросы и в том же ли порядке
// шлёт прежнее и новое окно. Длинные значения (картинка строкой base64) обрезаются
const brief = (value) => {
  const text = value === undefined ? '' : JSON.stringify(value)
  return text.length > 300 ? text.slice(0, 300) + '… всего ' + text.length : text
}
const note = (evt, line) => {
  const state = states.get(evt.sender.id)
  if (state) state.calls.push(line)
}

ipcMain.handle('info', (evt) => {
  note(evt, 'info')
  return { name: 'a', version: '0.1.0' }
})
ipcMain.handle('copy', (evt, text) => note(evt, 'copy ' + brief(text)))
ipcMain.handle('rpc', (evt, method, params) => {
  note(evt, method + ' ' + brief(params))
  const state = states.get(evt.sender.id)
  // slow: на этот запрос ядро ещё не ответило — окно показывает ожидание
  if (state.slow[method]) return new Promise((resolve) => hanging.push([evt, resolve]))
  return reply(() => rpc(state, method, params || {}))
})
ipcMain.handle('setup', (evt, action, payload) => {
  note(evt, 'setup.' + action + ' ' + brief(payload))
  const state = states.get(evt.sender.id)
  // hang: главный процесс не отвечает — окно остаётся на экране запуска
  return state.hang || state.slow['setup.' + action] ? new Promise((resolve) => hanging.push([evt, resolve])) : reply(() => {
    if (state.fail['setup.' + action]) throw new Error(state.fail['setup.' + action])
    if (action === 'create') state.setup = { stage: 'ready' }
    else if (action === 'pair') state.setup = { stage: 'pairing', request: state.pairRequest }
    else if (action === 'cancel') state.setup = { stage: 'choose' }
    else if (action === 'finish') state.setup = { stage: 'ready' }
    return state.setup
  })
})

// Код-пароль и блокировка: в приложении их ведёт главный процесс
ipcMain.handle('lock', (evt, action, payload) => {
  note(evt, 'lock.' + action + ' ' + brief(payload))
  const state = states.get(evt.sender.id)
  if (state.slow['lock.' + action]) return new Promise((resolve) => hanging.push([evt, resolve]))
  return reply(() => {
    if (state.fail['lock.' + action]) throw new Error(state.fail['lock.' + action])
    if (action === 'unlock') return (state.setup = { stage: 'ready' })
    if (action === 'erase') return (state.setup = { stage: 'choose' })
    if (action === 'set') state.lock.enabled = true
    else if (action === 'remove') state.lock.enabled = false
    else if (action === 'autolock') state.lock.autoLock = payload.autoLock
    return { ...state.lock }
  })
})

// Новая версия приложения: о ней окну тоже говорит главный процесс
ipcMain.handle('update', (evt, action) => {
  note(evt, 'update.' + action)
  const state = states.get(evt.sender.id)
  return reply(() => {
    if (state.fail['update.' + action]) throw new Error(state.fail['update.' + action])
    return action === 'state' ? state.update : null
  })
})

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
async function shoot(scene, side, index, target) {
  const state = base()
  state.calls = []
  if (scene.state) scene.state(state)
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
  states.set(win.webContents.id, state)
  const problems = []
  win.webContents.on('console-message', (evt) => {
    if (evt.level === 'error') problems.push('ошибка в окне: ' + evt.message)
  })
  const run = (code) => win.webContents.executeJavaScript(code, true)
  try {
    await win.loadFile(index)
    // Как в самопроверке: без анимации (в скрытом окне она застывает на первом кадре); и без мигающей черты ввода
    await win.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }')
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
    let image = null
    let before = null
    let shots = 0
    for (let stable = false; !stable && shots < 8; ) {
      win.webContents.invalidate()
      await run(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`)
      await sleep(150)
      image = await win.webContents.capturePage(undefined, { stayHidden: true })
      shots++
      const data = image.toBitmap()
      if (isBlank(data)) before = null
      else if (before !== null && sameFrame(before, data)) stable = true
      else before = data
      if (shots === 8 && !stable) problems.push('кадр не устоялся за 8 снимков')
    }
    fs.writeFileSync(target, image.toPNG())
    return { facts: await run(FACTS), problems, shots, calls: state.calls.slice() }
  } catch (err) {
    problems.push(err.message)
    // Сцена не снята: снимок от прошлого прогона за нынешний сойти не должен
    fs.rmSync(target, { force: true })
    return { facts: null, problems, calls: state.calls.slice() }
  } finally {
    states.delete(win.webContents.id)
    win.destroy()
  }
}

module.exports = { shoot }
