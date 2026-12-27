// Самопроверка приложения на одном компьютере.
//
// Запускает экземпляры приложения без показа окна и проходит в их окнах тот же путь, что и человек.
// Кнопки нажимаются и поля заполняются в настоящей странице; результат читается из неё же.
// Проверяется вся цепочка: окно -> главный процесс -> процесс Bare -> ядро -> Hyperswarm и обратно.
//
// Проход 1, два экземпляра: первый запуск, адрес, новый чат, приглашение, вход, сообщения, перезапуск,
// смайлики (шаг 8а), картинки (шаг 8б), имена и поиск (шаг 8в), непрочитанные (шаг 8г),
// темы и меню (шаг 8д), трей (шаг 8д0), голосовой звонок (шаг 8е), видеозвонок (шаг 8е2), код-пароль и блокировка
// (шаг 8ж), папка данных без открытого текста (шаг 8з).
// Проход 2, три экземпляра (первое и второе устройство одного человека и собеседник):
// подключение второго устройства, прежняя переписка на нём, работа без первого, напоминание
// о молчащем устройстве, новый чат на обоих устройствах, звонок на оба устройства (шаг 15а),
// отзыв через «Мои устройства».
// Первое устройство в нём закрывают раньше времени, как чаще всего и делает человек: сразу после
// выдачи ответа (шаг 11а) и до того, как вход второго устройства в чат закрепился (шаг 12а).
//
// В звонке вместо микрофона тестовый сигнал Chromium, вместо камеры нарисованная им картинка, в колонки
// не выводится ничего. Что звук и видео дошли, видно по замерам WebRTC на другом конце. Качество и путь
// между разными сетями здесь не проверяются.
//
// Проход 3, четыре экземпляра: групповой звонок, см. scripts/selftest-group.js.
// Проход 4, четыре экземпляра: групповой чат, см. scripts/selftest-groupchat.js.
// Проход 5, четыре экземпляра: звонок из группы, см. scripts/selftest-room.js.
// Проход 6, три экземпляра: чат «Сохранённые», см. scripts/selftest-saved.js.
// Проход 7, три экземпляра: «Пригласить в Kot», см. scripts/selftest-guests.js.
// Проход 8, два экземпляра: ссылки, их превью и набор стикеров, см. scripts/selftest-links.js.
// Проход 9, два экземпляра: русский и английский, см. scripts/selftest-language.js.
// Проход 10, один экземпляр: новогоднее оформление, см. scripts/selftest-newyear.js. В остальных оно выключено:
// иначе с 23 декабря по 9 января окно было бы другим.
// Проход 11, два экземпляра: несколько вложений сразу, см. scripts/selftest-attach.js.
//
// Запуск: npm run selftest
//   npm run selftest -- main        только проходы 1 и 2: чат на двоих и второе устройство;
//   npm run selftest -- group       только групповой звонок;
//   npm run selftest -- groupchat   только групповой чат;
//   npm run selftest -- saved       только «Сохранённые»;
//   npm run selftest -- guests      только «Пригласить в Kot»;
//   npm run selftest -- links       только ссылки, превью и набор стикеров;
//   npm run selftest -- language    только два языка;
//   npm run selftest -- newyear     только новогоднее оформление;
//   npm run selftest -- attach      только несколько вложений сразу;
//   по умолчанию экземпляры ищут друг друга через свои, местные узлы DHT: интернет не нужен;
//   npm run selftest -- --public   через общую сеть Holepunch, как в обычной работе.
require('../core/guard')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const electron = require('electron') // из Node это путь к electron.exe
const crypto = require('crypto')
const createTestnet = require('hyperdht/testnet')
const { encodeAddress } = require('../core/codec')
const { createReport, sleep } = require('../test/helpers')
const { SPY } = require('./selftestspy')
const { clock, until } = require('./clock')

// Ждёт, пока проверка вернёт не ложь, и отдаёт её ответ (until из test/helpers отдаёт только да или нет). Не дождались — исключение
async function waitValue(check, timeout) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await check()
    if (value) return value
    await sleep(300)
  }
  throw new Error('не дождались за ' + timeout + ' мс')
}
const groupPass = require('./selftest-group')
const groupChatPass = require('./selftest-groupchat')
const roomPass = require('./selftest-room')
const savedPass = require('./selftest-saved')
const guestsPass = require('./selftest-guests')
const linksPass = require('./selftest-links')
const languagePass = require('./selftest-language')
const newYearPass = require('./selftest-newyear')
const attachPass = require('./selftest-attach')

const ROOT = path.join(__dirname, '..')
const DATA = path.join(ROOT, '.data')
const SHOTS = path.join(DATA, 'selftest')
const TIMEOUT = 1200000
// Порог опоздания для самопроверки: две секунды вместо минуты, чтобы не ждать
const LATE_MS = 2000
// Порог молчания своего устройства во втором проходе: секунды вместо 14 дней
const SILENT_MS = 12000
// Пункты меню, которые с 0.15.0 стали разделами окна настроек
const SETTINGS_SECTIONS = { 'my-name-button': 'profile', 'my-address': 'profile', 'devices-button': 'devices', 'passcode-button': 'passcode' }
const usePublic = process.argv.includes('--public')
// Только первые два прохода
const onlyMain = process.argv.includes('main')
// Только третий, четвёртый или пятый проход, без первых двух
const onlyGroup = process.argv.includes('group')
const onlyGroupChat = process.argv.includes('groupchat')
const onlyRoom = process.argv.includes('room')
const onlySaved = process.argv.includes('saved')
const onlyGuests = process.argv.includes('guests')
const onlyLinks = process.argv.includes('links')
const onlyLanguage = process.argv.includes('language')
const onlyNewYear = process.argv.includes('newyear')
const onlyAttach = process.argv.includes('attach')

const q = (testId) => `document.querySelector('[data-testid="${testId}"]')`
const sel = (selector) => `document.querySelector(${JSON.stringify(selector)})`
// Код для страницы: смотрят в её окно (оно выбрано и его видно) или нет
const watched = (on, visible = on) => `(() => {
  document.hasFocus = () => ${on ? 'true' : 'false'}
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${visible ? 'visible' : 'hidden'}' })
  window.dispatchEvent(new Event('${on ? 'focus' : 'blur'}'))
  document.dispatchEvent(new Event('visibilitychange'))
  return true
})()`
const chatItem = (address) => `[data-testid="chat-item"][data-peer="${address}"]`
// Строка под названием выбранного чата в списке
const ACTIVE_PREVIEW = '[data-testid="chat-item"][data-active="true"] [data-testid="chat-preview"]'
// Чужое (не это) устройство в окне «Мои устройства»
const OTHER = '[data-testid="device-item"][data-current="false"]'

// Один запущенный экземпляр приложения и управление его окном
class Instance {
  constructor(name, extra) {
    this.name = name
    this.errors = []
    this.lines = []
    this.pending = new Map()
    this.nextId = 1

    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const args = [ROOT, '--name', 'selftest-' + name, '--hidden', '--selftest', '--late-ms', String(LATE_MS), ...extra]
    this.child = spawn(electron, args, { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
    this.child.stdout.on('data', (data) => this.lines.push(data.toString('utf8')))
    this.child.stderr.on('data', () => {})
    this.exited = new Promise((resolve) => this.child.once('exit', resolve))

    // booted: ядро запущено, личность есть. При первом запуске это происходит после выбора в окне
    this.stage = null
    this.booted = new Promise((resolve) => {
      this.onBooted = resolve
    })
    // ready: окно открыто. Значение — профиль или null, если личности на устройстве ещё нет
    this.ready = new Promise((resolve, reject) => {
      this.child.on('message', (message) => {
        if (message.event === 'booted') return this.onBooted(message.profile)
        if (message.event === 'ready') {
          this.stage = message.stage
          return resolve(message.profile)
        }
        if (message.event === 'failed') return reject(new Error(message.text))
        if (message.event === 'window-error') return this.errors.push(message.text)
        const request = this.pending.get(message.id)
        if (!request) return
        this.pending.delete(message.id)
        if (message.ok) request.resolve(message.value)
        else request.reject(new Error(message.error))
      })
      this.exited.then((code) => reject(new Error('экземпляр ' + name + ' завершился, код ' + code)))
    })
    this.ready.catch(() => {})
  }

  command(message) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.child.send({ id, ...message })
    })
  }

  // Выполняет код в странице окна
  eval(code) {
    return this.command({ cmd: 'eval', code })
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

  // То же по произвольному селектору
  async clickSel(selector, timeout = 30000) {
    await this.waitFor(`(() => { const el = ${sel(selector)}; return !!el && !el.disabled })()`, 'кнопка ' + selector, timeout)
    await this.eval(`${sel(selector)}.click()`)
  }

  // Клавиша, нажатая там, где стоит фокус. Отдаёт, где он оказался после неё: в каком меню или окне и на чём
  async key(key, { shift = false } = {}) {
    await this.eval(`(document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', shiftKey: ${shift}, bubbles: true, cancelable: true }))`)
    return this.focused()
  }

  // Где стоит фокус: «меню или окно: элемент»; пусто — нигде
  focused() {
    return this.eval(`(() => {
      const el = document.activeElement
      if (!el || el === document.body) return ''
      const layer = el.closest('[role="menu"], [role="dialog"]')
      const name = (one) => one.getAttribute('data-testid') || one.tagName
      return (layer === null ? '' : name(layer) + ': ') + name(el)
    })()`)
  }

  // Есть ли сейчас в окне такой элемент
  has(testId) {
    return this.eval(`!!${q(testId)}`)
  }

  // Новый чат, группы, приглашения и настройки лежат в меню слева вверху: его открывают кнопкой, как человек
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

  // Нажать пункт меню. Имя, устройства и код-пароль с 0.15.0 — разделы окна настроек: открываем его на нужном
  async menu(testId) {
    await this.openMenu()
    const section = SETTINGS_SECTIONS[testId]
    if (section === undefined) return this.click(testId)
    await this.click('settings-button')
    await this.clickSel(`[data-testid="settings-tab"][data-section="${section}"]`)
    await this.waitFor(`(${q('settings')} || { dataset: {} }).dataset.section === '${section}'`, 'раздел настроек ' + section)
  }

  // Сохранить имя в настройках и закрыть их
  async saveName() {
    await this.click('my-name-submit')
    await this.waitFor(`!!${q('my-name-saved')}`, 'имя записано')
    await this.click('dialog-close')
    await this.waitFor(`!${q('dialog')}`, 'настройки закрыты')
  }

  // Выбрать тему в меню: раскрыть список под пунктом «Тема» и нажать нужную. Меню остаётся открытым
  async chooseTheme(choice) {
    await this.openMenu()
    if (!(await this.has('theme-list'))) await this.click('theme-button')
    await this.clickSel(`[data-testid="theme-option"][data-choice="${choice}"]`)
    await this.waitFor(`document.documentElement.dataset.theme !== undefined && (${q('theme-button')} || {}).dataset?.choice === '${choice}'`, 'тема ' + choice)
  }

  // Свой адрес целиком: он в настройках, в разделе «Профиль». Пока окно не получило сведений о личности, его там нет
  async address() {
    await this.menu('my-address')
    const address = await this.waitFor(`((text) => text.length === 52 && text)((${q('my-address')} || {}).textContent || '')`, 'адрес в профиле')
    await this.click('dialog-close')
    await this.waitFor(`!${q('dialog')}`, 'настройки закрыты')
    return address
  }

  // Прочесть надпись из меню
  async menuText(testId) {
    await this.openMenu()
    // «…» стоит, пока окно ещё не получило сведений о личности: сразу после ввода кода это обычное дело
    const text = await this.waitFor(`((text) => (text === '…' ? null : text))((${q(testId)} || {}).textContent)`, 'текст ' + testId)
    await this.closeMenu()
    return text
  }

  // Окно самопроверки скрыто, а «прочитано» окно ставит, только когда в него смотрят: оно выбрано и его видно.
  // Выбрано ли окно и видно ли его, проверка говорит странице сама
  focus(on, visible = on) {
    return this.eval(watched(on, visible))
  }

  // Окно заново, и живёт оно с этого момента по местному времени: '2026-12-31T23:59:50'. ready — чего на странице ждать,
  // seen — смотрят ли в окно с самого начала
  async clock(at, { ready = 'chat-list', seen = true } = {}) {
    await this.command({ cmd: 'before', code: clock(until(at)) + '\n' + watched(seen) })
    await this.waitFor(`!!${q(ready)}`, 'окно в день ' + at)
  }

  // Чаты так, как они нарисованы в списке
  chats() {
    return this.eval(`[...document.querySelectorAll('[data-testid="chat-item"]')].map((el) => ({
      peer: el.dataset.peer,
      title: el.dataset.title,
      shownTitle: el.querySelector('[data-testid="chat-item-title"]').textContent,
      letters: el.querySelector('[data-testid="avatar"]').textContent,
      unread: Number(el.dataset.unread),
      badge: (el.querySelector('[data-testid="chat-unread"]') || {}).textContent || null,
      preview: el.querySelector('[data-testid="chat-preview"]').textContent,
      active: el.dataset.active === 'true',
      twin: !!el.querySelector('[data-testid="chat-twin"]')
    }))`)
  }

  // Устройства так, как они нарисованы в окне «Мои устройства»
  devices() {
    return this.eval(`[...document.querySelectorAll('[data-testid="device-item"]')].map((el) => ({
      device: el.dataset.device,
      name: el.querySelector('[data-testid="device-name"]').textContent,
      current: el.dataset.current === 'true',
      silent: el.dataset.silent === 'true',
      accepted: el.dataset.accepted === 'true',
      revoke: el.dataset.revoke,
      account: el.dataset.account,
      chats: [...el.querySelectorAll('[data-testid="device-chat"]')].map((c) => c.dataset.state).sort(),
      status: (el.querySelector('[data-testid="device-status"]') || {}).textContent || '',
      canRevoke: !!el.querySelector('[data-testid="device-revoke"]')
    }))`)
  }

  // Ждёт, пока чужое устройство в окне «Мои устройства» не окажется в нужном состоянии
  async waitDevice(test, what, timeout = 60000) {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = (await this.devices()).find((d) => !d.current) || null
      if (last !== null && test(last)) return last
      await sleep(200)
    }
    throw new Error(this.name + ': не дождались — ' + what + ' (' + JSON.stringify(last) + ')')
  }

  // Вводит текст в поле так, чтобы React это заметил: через родной сеттер и событие input.
  // Поле сообщения (с 0.20.1) — редактируемый блок со смайликами-картинками: в него текст вставляется,
  // как вставил бы человек из буфера обмена, вместо всего, что там было. Пустая строка — стереть всё.
  // Пока такое поле недоступно (чат ещё не готов), текст оно не принимает: сначала ждём, когда откроется
  async type(testId, text) {
    await this.waitFor(`!!${q(testId)}`, 'поле ' + testId)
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

  // Сообщения так, как они нарисованы в ленте
  messages() {
    return this.eval(`[...document.querySelectorAll('[data-testid="message"]')].map((el) => ({
      // У стикера текста на экране нет
      text: (el.querySelector('[data-testid="message-text"]') || {}).textContent || '',
      sticker: el.dataset.sticker || null,
      mine: el.dataset.mine === 'true',
      late: el.dataset.late === 'true',
      history: el.dataset.history === 'true',
      fixed: el.dataset.fixed === 'true',
      // Сколько человек прочитали своё сообщение; null — никто. ticks — подсказка у галочек
      read: el.dataset.read === undefined ? null : Number(el.dataset.read),
      ticks: (el.querySelector('[data-testid="message-ticks"]') || {}).title || null,
      emojiOnly: el.dataset.emojiOnly === 'true',
      picture: el.dataset.picture === 'true',
      size: getComputedStyle(el.querySelector('[data-testid="message-text"]') || el).fontSize,
      note: (el.querySelector('[data-testid="message-late"]') || {}).textContent || null,
      pos: Number(el.dataset.pos),
      quote: (el.querySelector('[data-testid="message-quote"]') || {}).textContent || null,
      edited: !!el.querySelector('[data-testid="message-edited"]'),
      removed: (el.querySelector('[data-testid="message-removed"]') || {}).textContent || null,
      flash: el.dataset.flash === 'true',
      // Реакции строкой: «like:2* love:1», звёздочка — среди них своя
      reactions: [...el.querySelectorAll('[data-testid="reaction"]')].map((r) => r.dataset.cat + ':' + r.dataset.count + (r.dataset.mine === 'true' ? '*' : '')).join(' ')
    }))`)
  }

  // Ждёт, пока сообщение с таким текстом не окажется в нужном виде. Возвращает его или последнее увиденное
  async waitMessageBy(text, test, timeout = 30000) {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = (await this.messages()).find((m) => m.text === text) || null
      if (test(last)) return last
      await sleep(150)
    }
    return last
  }

  // Меню сообщения с таким текстом: правой кнопкой мыши, как человек
  async messageMenu(text) {
    await this.waitFor(
      `(() => {
      const el = [...document.querySelectorAll('[data-testid="message"]')].find((m) => (m.querySelector('[data-testid="message-text"]') || {}).textContent === ${JSON.stringify(text)})
      if (!el) return false
      const box = el.getBoundingClientRect()
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }))
      return true
    })()`,
      'сообщение «' + text + '»'
    )
    await this.waitFor(`!!${q('message-menu')}`, 'меню сообщения')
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

  // Ждёт стикер в ленте. Возвращает, как он нарисован: ширина, загрузился ли рисунок, есть ли под ним пузырь
  async waitSticker(id) {
    const found = `document.querySelector('[data-testid="message"][data-sticker="${id}"]')`
    return this.waitFor(
      `(() => {
        const el = ${found}
        const img = el && el.querySelector('img')
        if (!img || !img.complete) return null
        return { loaded: img.naturalWidth > 0, width: Math.round(img.getBoundingClientRect().width), alt: img.alt, background: getComputedStyle(el.firstElementChild).backgroundColor }
      })()`,
      'стикер ' + id
    ).catch(() => null)
  }

  // Плашка звонка так, как она нарисована, или видео, занявшее место переписки (large); null — нет ни того, ни другого
  panel() {
    return this.eval(`(() => {
      const el = ${q('call-panel')} || ${q('call-stage')}
      if (!el) return null
      const textOf = (id) => (el.querySelector('[data-testid="' + id + '"]') || {}).textContent || ''
      return {
        chat: el.dataset.chatId,
        large: el.dataset.testid === 'call-stage',
        stage: el.dataset.stage,
        line: el.dataset.line,
        reason: el.dataset.reason,
        title: textOf('call-title'),
        status: textOf('call-status'),
        error: textOf('call-error')
      }
    })()`)
  }

  // Ждёт, пока плашка звонка не станет такой, как нужно. Возвращает последнюю увиденную
  async waitPanel(test, timeout = 20000) {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await this.panel()
      if (test(last)) return last
      await sleep(100)
    }
    return last
  }

  // Звук последнего разговора по замерам WebRTC в этом окне: что принято от собеседника и каким путём
  sound() {
    return this.eval(`(async () => {
      const line = window.callSpy.lines[window.callSpy.lines.length - 1]
      if (!line) return null
      const out = { state: line.connectionState, packets: 0, energy: 0, path: '', cipher: '', codec: '' }
      const stats = await line.getStats()
      for (const item of stats.values()) {
        if (item.type === 'inbound-rtp' && item.kind === 'audio') {
          out.packets = item.packetsReceived
          out.energy = item.totalAudioEnergy
          out.codec = (stats.get(item.codecId) || {}).mimeType || ''
        }
        if (item.type === 'transport') {
          out.cipher = item.dtlsState === 'connected' ? item.srtpCipher || '' : ''
          const pair = stats.get(item.selectedCandidatePairId)
          if (pair) out.path = stats.get(pair.localCandidateId).candidateType + ' -> ' + stats.get(pair.remoteCandidateId).candidateType
        }
      }
      return out
    })()`)
  }

  // Микрофон на плашке звонка и тот, с которого на самом деле идёт звук
  mic() {
    return this.eval(`(() => {
      const el = ${q('call-mic')}
      const { mics, lines } = window.callSpy
      const sender = lines.length === 0 ? null : lines[lines.length - 1].getSenders()[0]
      const live = mics.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === 'live')
      return {
        shown: el === null ? null : el.selectedOptions[0].textContent,
        options: el === null ? [] : [...el.options].map((option) => ({ id: option.value, name: option.textContent })),
        sent: sender && sender.track ? sender.track.label : null,
        live: live.map((track) => track.label),
        opened: mics.length,
        silent: !!${q('call-mic-silent')}
      }
    })()`)
  }

  // Ждёт, пока с микрофоном не станет так, как нужно. Возвращает последнее увиденное
  async waitMic(test, timeout = 8000) {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await this.mic()
      if (test(last)) return last
      await sleep(100)
    }
    return last
  }

  // «Подключить» к компьютеру другой набор микрофонов. change — тело функции от списка all. С ended нынешний
  // микрофон при этом «вынули»
  plug(change, ended = false) {
    return this.eval(`(() => {
      const { mics, plug } = window.callSpy
      plug((all) => { ${change} })
      if (${ended}) for (const track of mics.flatMap((stream) => stream.getTracks())) if (track.readyState === 'live') track.dispatchEvent(new Event('ended'))
      return true
    })()`)
  }

  // Видео: что нарисовано на плашке или на месте переписки, какие камеры включены и что принято от собеседника.
  // own и peer — чья картинка показана крупной (или единственной); corner — есть ли своя в углу
  video() {
    return this.eval(`(async () => {
      const { cams, lines } = window.callSpy
      const live = cams.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === 'live')
      const el = ${q('call-picture')}
      const shown = el === null || el.srcObject === null ? null : el.srcObject.getVideoTracks()[0]
      const out = {
        live: live.map((track) => track.label),
        opened: cams.length,
        own: shown !== null && live.includes(shown),
        peer: shown !== null && !cams.some((stream) => stream.getTracks().includes(shown)),
        corner: !!${q('call-own-picture')},
        width: el === null ? 0 : el.videoWidth,
        played: el === null ? 0 : el.getVideoPlaybackQuality().totalVideoFrames,
        frames: 0,
        codec: '',
        sent: 0,
        sentCodec: '',
        rate: 0
      }
      const line = lines[lines.length - 1]
      if (!line || line.connectionState === 'closed') return out
      const place = line.getTransceivers().find((one) => one.receiver.track.kind === 'video')
      if (place) out.rate = (place.sender.getParameters().encodings[0] || {}).maxBitrate || 0
      const stats = await line.getStats()
      for (const item of stats.values()) {
        if (item.kind !== 'video') continue
        const codec = (stats.get(item.codecId) || {}).mimeType || ''
        if (item.type === 'inbound-rtp') Object.assign(out, { frames: item.framesDecoded, codec })
        if (item.type === 'outbound-rtp') Object.assign(out, { sent: item.framesSent, sentCodec: codec })
      }
      return out
    })()`)
  }

  // Ждёт, пока с видео не станет так, как нужно. Возвращает последнее увиденное
  async waitVideo(test, timeout = 15000) {
    const started = Date.now()
    let last = null
    while (Date.now() - started < timeout) {
      last = await this.video()
      if (test(last)) return last
      await sleep(100)
    }
    return last
  }

  // Что осталось включённым после звонков: микрофоны, камеры и соединения
  leftovers() {
    return this.eval(`({
      mics: window.callSpy.mics.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === 'live').length,
      cams: window.callSpy.cams.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === 'live').length,
      screens: window.callSpy.screens.flatMap((stream) => stream.getTracks()).filter((track) => track.readyState === 'live').length,
      lines: window.callSpy.lines.filter((line) => line.connectionState !== 'closed').length,
      calls: window.callSpy.lines.length
    })`)
  }

  // Выбирает значение в списке <select> так, чтобы React это заметил
  async choose(testId, value) {
    await this.waitFor(`!!${q(testId)}`, 'список ' + testId)
    await this.eval(`(() => {
      const el = ${q(testId)}
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(String(value))})
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }

  // Как будто за компьютером никого нет столько секунд. Возвращает, заблокировано ли приложение
  idle(seconds, slept) {
    return this.command({ cmd: 'idle', seconds, slept })
  }

  // Ждёт экрана блокировки. Страница при этом загружается заново, запрос к ней в это время может не получить ответа
  async waitLocked(timeout = 15000) {
    const started = Date.now()
    while (Date.now() - started < timeout) {
      const shown = await Promise.race([this.has('unlock-input').catch(() => false), sleep(1000).then(() => false)])
      if (shown) return true
      await sleep(100)
    }
    return false
  }

  // Набрать код на экране блокировки. Возвращает текст отказа или null, если приложение открылось
  // Набранный целиком код окно проверяет само, и кнопка уже выключена; остальным её нажимаем
  async unlock(passcode) {
    await this.eval(`(${q('unlock-error')} || { remove() {} }).textContent = ''`)
    await this.type('unlock-input', passcode)
    await this.eval(`(() => { const el = ${q('unlock-submit')}; if (el && !el.disabled) el.click() })()`)
    return this.waitFor(
      `${q('app')} ? { error: null } : (${q('unlock-error')} || {}).textContent ? { error: ${q('unlock-error')}.textContent } : null`,
      'ответ на код',
      60000
    ).then((state) => state.error)
  }

  async send(text) {
    await this.type('composer-input', text)
    await this.click('composer-send')
  }

  async shot(name) {
    // Скрытое окно рисует кадры с задержкой: ждём, пока страница нарисует то, что сейчас в ней есть,
    // иначе на снимок попадёт прежний кадр
    await Promise.race([this.eval('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))'), sleep(3000)])
    await sleep(400)
    const file = path.join(SHOTS, name + '.png')
    const info = await this.command({ cmd: 'shot', file })
    return { file, ...info }
  }

  // QR-код, который окно показывает по кнопке, — картинкой PNG 480×480 и строкой, что в нём.
  // Цвета у кода в окне — из темы (CSS), а у картинки их нет: на время снимка они прописаны прямо в SVG
  async qrImage(button) {
    await this.click(button)
    await this.waitFor(`!!${q('qr-code')}`, 'QR-код')
    const shown = await this.eval(`(async () => {
      const code = ${q('qr-code')}
      const svg = code.cloneNode(true)
      svg.setAttribute('width', '400')
      svg.setAttribute('height', '400')
      svg.querySelector('rect').setAttribute('fill', '#ffffff')
      svg.querySelector('path').setAttribute('fill', '#000000')
      const img = new Image()
      img.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 480
      const g = canvas.getContext('2d')
      g.fillStyle = '#ffffff'
      g.fillRect(0, 0, 480, 480)
      g.drawImage(img, 40, 40)
      return { text: code.dataset.text, modules: Number(code.dataset.modules), png: canvas.toDataURL('image/png') }
    })()`)
    await this.click('qr-show-done')
    await this.waitFor(`!${q('qr-show')}`, 'окно QR-кода закрыто')
    return shown
  }

  // Картинку — в окно «Сканировать QR»: файлом (how = 'file') или вставкой из буфера ('paste').
  // Возвращает, закрылось ли окно (код прочитан)
  async scanImage(button, png, how = 'file') {
    await this.click(button)
    await this.waitFor(`!!${q('qr-scan')}`, 'окно «Сканировать QR»')
    await this.eval(`(() => {
      const png = ${JSON.stringify(png)}
      const bytes = Uint8Array.from(atob(png.split(',')[1]), (c) => c.charCodeAt(0))
      const transfer = new DataTransfer()
      transfer.items.add(new File([bytes], 'qr.png', { type: 'image/png' }))
      if (${JSON.stringify(how)} === 'paste') {
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
      } else {
        const input = ${q('qr-file')}
        input.files = transfer.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      }
    })()`)
    return this.waitFor(`!${q('qr-scan')}`, 'код прочитан', 10000).then(
      () => true,
      () => false
    )
  }

  async quit() {
    if (this.child.exitCode !== null) return
    this.command({ cmd: 'quit' }).catch(() => {})
    await this.exited
  }
}

async function main() {
  const report = createReport('Самопроверка приложения: чат на двоих, имена, второе устройство, отзыв')

  // Каждый прогон начинается с чистых данных: личности создаются заново
  for (const name of ['app-selftest-a', 'app-selftest-b', 'app-selftest-a1', 'app-selftest-a2', 'app-selftest-a3', 'app-selftest-a4', 'app-selftest-p', 'app-selftest-w', ...[...groupPass.NAMES, ...groupChatPass.NAMES, ...savedPass.NAMES, ...roomPass.NAMES, ...guestsPass.NAMES, ...linksPass.NAMES, ...languagePass.NAMES, ...newYearPass.NAMES, ...attachPass.NAMES].map((name) => 'app-selftest-' + name), 'selftest']) {
    fs.rmSync(path.join(DATA, name), { recursive: true, force: true })
  }
  fs.mkdirSync(SHOTS, { recursive: true })

  const testnet = usePublic ? null : await createTestnet(3)
  const net = usePublic ? [] : ['--bootstrap', testnet.bootstrap.map((n) => n.host + ':' + n.port).join(',')]
  report.note(usePublic ? 'сеть: общая DHT Holepunch' : 'сеть: местные узлы DHT, интернет не нужен')

  const running = new Set()
  const launch = (name, extra = []) => {
    const instance = new Instance(name, [...net, ...extra])
    running.add(instance)
    instance.exited.then(() => running.delete(instance))
    // По умолчанию в окно «смотрят»: открытый чат считается прочитанным. Шаг 8г это выключает.
    // И день для окна обычный, когда бы проверку ни запустили: новогоднее оформление проверяет свой проход
    instance.ready
      .then(() => instance.eval(`localStorage.setItem('kot.newyear', 'off')`))
      .then(() => instance.focus(true))
      .catch(() => {})
    return instance
  }
  const killer = setTimeout(() => {
    console.log('\nНе уложились в ' + TIMEOUT / 1000 + ' секунд, останавливаю')
    for (const instance of running) instance.child.kill()
    process.exit(1)
  }, TIMEOUT)

  const errors = []
  const stop = async (instance) => {
    await instance.quit()
    errors.push(...instance.errors.map((text) => instance.name + ': ' + text))
  }
  // Первый запуск: личности на устройстве нет, окно предлагает выбор. Создаём новую
  const create = async (instance) => {
    await instance.ready
    await instance.click('setup-create')
    return instance.booted
  }

  // Проходы 3, 4 и 5: четыре человека (scripts/selftest-group.js, selftest-groupchat.js и selftest-room.js)
  const runGroup = async (pass) => {
    const earlier = errors.length
    await pass({ report, launch, create, stop, spy: SPY, q, chatItem })
    const own = errors.slice(earlier)
    report.check('ошибок в окнах не было', own.length === 0, own.slice(0, 3).join(' | '))
  }

  const fail = (err) => {
    report.check('сценарий дошёл до конца', false, err.message)
    for (const instance of running) {
      const tail = instance.lines.join('').trim().split('\n').slice(-6)
      for (const line of tail) report.note(instance.name + ': ' + line)
      instance.child.kill()
    }
  }
  const finish = async () => {
    clearTimeout(killer)
    if (testnet !== null) await testnet.destroy()
    process.exit(report.finish() === 0 ? 0 : 1)
  }

  if (onlyGroup || onlyGroupChat || onlyRoom || onlySaved || onlyGuests || onlyLinks || onlyLanguage || onlyNewYear || onlyAttach) {
    await runGroup(onlyAttach ? attachPass : onlyNewYear ? newYearPass : onlyLanguage ? languagePass : onlyLinks ? linksPass : onlyGuests ? guestsPass : onlySaved ? savedPass : onlyRoom ? roomPass : onlyGroup ? groupPass : groupChatPass).catch(fail)
    return finish()
  }

  try {
    // ---------------------------------------------------------------
    report.step('1. Первый запуск: создаётся личность, окно показывает адрес')
    let a = launch('a')
    const firstProfile = await create(a)
    await a.openMenu()
    const inMenu = await a.eval(`({ copy: !!${q('my-address-copy')}, qr: !!${q('my-address-qr')}, whole: !!${q('my-address')} })`)
    await a.closeMenu()
    const firstAddress = await a.address().catch(() => '')
    report.check('экземпляр А запустился, окно открылось', true)
    report.check('в профиле показан адрес из 52 знаков', firstAddress.length === 52 && firstAddress === firstProfile.address, firstAddress)
    report.check('в меню у «Моего адреса» кнопки «Скопировать» и QR, а самого адреса нет', inMenu.copy && inMenu.qr && !inMenu.whole, JSON.stringify(inMenu))
    report.check('секрет личности лежит зашифрованным файлом', fs.existsSync(path.join(DATA, 'app-selftest-a', 'identity.secret')))
    const secretBytes = fs.readFileSync(path.join(DATA, 'app-selftest-a', 'identity.secret'))
    report.check('в файле секрета нет открытого текста', !secretBytes.toString('latin1').includes('mnemonic'))
    await stop(a)

    report.step('2. Перезапуск: личность и устройство те же')
    a = launch('a')
    const profileA = await a.ready
    report.check('адрес после перезапуска тот же', profileA.address === firstAddress)
    report.check('ключ устройства тот же', profileA.device === firstProfile.device)

    // ---------------------------------------------------------------
    report.step('3. Второй экземпляр со своим именем и своей папкой данных')
    let b = launch('b')
    const profileB = await create(b)
    report.check('экземпляр Б запустился рядом с А', true)
    report.check('у него своя личность', profileB.address !== profileA.address && profileB.address.length === 52)
    // Новичку не надо искать меню: с чего начать, стоит посреди окна
    await b.waitFor(`!!${q('start-join')}`, 'первый экран')
    await b.shot('1-b-start')
    await b.click('start-join')
    const joinOpen = await b.waitFor(`!!${q('join-invite')}`, 'окно «Войти по приглашению»', 10000).catch(() => false)
    await b.key('Escape')
    await b.click('start-invite')
    const inviteOpen = await b.waitFor(`!!${q('dialog')} && !${q('join-invite')}`, 'окно «Пригласить в Kot»', 10000).catch(() => false)
    await b.key('Escape')
    // «Скопировать мой адрес» здесь не нажимается: он ушёл бы в настоящий буфер обмена этого компьютера
    const start = await b.eval(`[...${q('empty')}.querySelectorAll('button')].map((el) => el.textContent).join('; ')`)
    report.check('чатов нет: на первом экране сразу видно, с чего начать, и кнопки открывают свои окна', joinOpen === true && inviteOpen === true && start === 'У меня есть приглашение; Пригласить в Kot; Скопировать мой адрес', start)

    // ---------------------------------------------------------------
    report.step('4. Б создаёт чат с адресом А и получает приглашение')
    await b.menu('new-chat-button')
    await b.type('new-chat-address', profileA.address)
    await b.click('new-chat-submit')
    const invite = await b.text('invite-text')
    report.check('окно Б показало приглашение из 104 знаков', invite.length === 104)
    // QR-код приглашения (с 0.19.0): окно поверх окна, Esc закрывает только верхнее
    await b.click('invite-qr')
    await b.waitFor(`!!${q('qr-code')}`, 'QR-код приглашения')
    await b.shot('1-b-invite-qr')
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const qrEscaped = await b.waitFor(`!${q('qr-show')}`, 'окно QR закрыто', 5000).catch(() => false)
    report.check('Esc закрывает только окно с QR-кодом, окно «Новый чат» с приглашением остаётся', qrEscaped === true && (await b.has('invite-text')))
    const inviteQr = await b.qrImage('invite-qr')
    report.check(
      'у приглашения кнопка «QR-код»: в коде то же приглашение, буквенно-цифровым режимом — 37 клеток, а не 41 байтами',
      inviteQr.text === invite && inviteQr.modules === 37,
      inviteQr.modules + ' клеток'
    )
    await b.click('dialog-close')
    const stateB = await b.waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state`, 'состояние чата у Б')
    report.check('чат у Б открыт, писать можно сразу', stateB === 'ready')
    report.check('пока А не вошёл, Б видит приглашение в чате', (await b.text('chat-invite')) === invite)
    const bannerQr = await b.qrImage('chat-invite-qr')
    report.check('у приглашения в чате тоже есть «QR-код» с тем же приглашением', bannerQr.text === invite)

    // ---------------------------------------------------------------
    report.step('5. А вставляет приглашение и входит в чат')
    await a.menu('join-button')
    // Приглашение А берёт с QR-кода картинкой (с 0.19.0). Не прочиталось — вставляет текстом, чтобы проверка шла дальше
    const inviteScanned = await a.scanImage('join-scan', inviteQr.png)
    const inviteRead = await a.eval(`${q('join-invite')}.value`)
    report.check('«Сканировать QR» с картинкой кода ставит приглашение в поле, окно сканирования закрывается', inviteScanned && inviteRead === invite, inviteRead.slice(0, 16))
    if (inviteRead !== invite) await a.type('join-invite', invite)
    await a.click('join-submit')
    const joined = await a
      .waitFor(`(${q('chat-state')} || { dataset: {} }).dataset.state === 'ready'`, 'вход А в чат', 60000)
      .catch(() => false)
    report.check('А нашёл Б через Hyperswarm и вошёл в чат по справке', joined === true)

    // ---------------------------------------------------------------
    report.step('6. Сообщения в обе стороны')
    await a.send('Привет! Это А.')
    const atB = await b.waitMessage('Привет! Это А.')
    report.check('сообщение А нарисовано в ленте Б как чужое', atB !== null && atB.mine === false)
    await b.send('Привет, А. Это Б.')
    const atA = await a.waitMessage('Привет, А. Это Б.')
    report.check('сообщение Б нарисовано в ленте А как чужое', atA !== null && atA.mine === false)
    const fixedA = await a.waitMessage('Привет! Это А.', { fixed: true })
    const fixedB = await b.waitMessage('Привет, А. Это Б.', { fixed: true })
    report.check('оба сообщения закреплены (у своих стоит ✓✓)', fixedA !== null && fixedB !== null)
    const shotA = await a.shot('1-a-chat')
    const shotB = await b.shot('1-b-chat')
    report.check('снимок окна А не пустой', shotA.colors > 8, shotA.width + '×' + shotA.height + ', цветов ' + shotA.colors)
    report.check('снимок окна Б не пустой', shotB.colors > 8, shotB.width + '×' + shotB.height + ', цветов ' + shotB.colors)

    // ---------------------------------------------------------------
    report.step('7. Перезапуск без собеседника: переписка читается с диска')
    await stop(a)
    await stop(b)
    a = launch('a')
    await a.ready
    await a.click('chat-item')
    const restored = await a.waitMessage('Привет, А. Это Б.')
    const feedA = (await a.messages()).map((m) => (m.mine ? 'я: ' : 'он: ') + m.text)
    report.check('лента А после перезапуска на месте', restored !== null && feedA.length === 2, feedA.join('  /  '))
    // С 0.16.0 короткая переписка стоит внизу, у поля ввода, а не наверху с пустотой под ней
    const gap = await a.eval(`(() => {
      const feed = ${q('feed')}
      const rows = feed.querySelectorAll('[data-testid="message"]')
      return Math.round(feed.getBoundingClientRect().bottom - rows[rows.length - 1].getBoundingClientRect().bottom)
    })()`)
    report.check('короткая переписка стоит внизу ленты, у поля ввода', gap >= 0 && gap < 40, gap + ' пикс. от последнего сообщения до низа ленты')
    // Последнее сообщение в чате — от Б, окно не в фокусе. Прочитанный при запуске список не новость: звука нет
    await sleep(1500)
    const startSounds = await a.eval(`Number(document.documentElement.dataset.soundCount || 0)`)
    report.check('при запуске прежнее сообщение не звучит', startSounds === 0, 'звуков ' + startSounds)

    // ---------------------------------------------------------------
    report.step('8. Писали порознь: лента по приходу и подпись опоздавшего')
    await a.send('А пишет, пока Б не в сети')
    const pending = await a.waitMessage('А пишет, пока Б не в сети')
    report.check('сообщение без собеседника в ленте есть, но не закреплено (✓)', pending !== null && !pending.fixed)
    await stop(a)

    await sleep(LATE_MS + 1500) // Б пишет заметно позже
    b = launch('b')
    await b.ready
    await b.click('chat-item')
    await b.waitMessage('Привет, А. Это Б.')
    await b.send('Б пишет позже, пока А не в сети')
    await b.waitMessage('Б пишет позже, пока А не в сети')

    a = launch('a')
    await a.ready
    await a.click('chat-item')
    const lateAtB = await b.waitMessage('А пишет, пока Б не в сети', { fixed: true }, 60000)
    await a.waitMessage('Б пишет позже, пока А не в сети', { fixed: true }, 60000)
    const endB = (await b.messages()).map((m) => m.text)
    const endA = (await a.messages()).map((m) => m.text)
    report.check(
      'у Б написанное раньше сообщение А встало в конец ленты, прочитанное не сдвинулось',
      endB.join('|') === 'Привет! Это А.|Привет, А. Это Б.|Б пишет позже, пока А не в сети|А пишет, пока Б не в сети',
      endB.join('  /  ')
    )
    report.check(
      'у А своё сообщение осталось на месте, сообщение Б встало в конец',
      endA.join('|') === 'Привет! Это А.|Привет, А. Это Б.|А пишет, пока Б не в сети|Б пишет позже, пока А не в сети',
      endA.join('  /  ')
    )
    report.check('у Б опоздавшему подписано время написания', lateAtB !== null && lateAtB.late && /написано \d\d:\d\d/.test(lateAtB.note || ''), (lateAtB && lateAtB.note) || '')
    const lateAtA = (await a.messages()).filter((m) => m.late)
    report.check('у А опоздавших нет: сообщение Б написано позже', lateAtA.length === 0)
    const shotLate = await b.shot('2-b-late')
    await a.shot('2-a-late')
    report.check('снимок окна Б с опоздавшим сообщением не пустой', shotLate.colors > 8, 'цветов ' + shotLate.colors)

    // ---------------------------------------------------------------
    report.step('8а0. Поле ввода растёт с текстом до десяти строк, дальше прокрутка в самом поле')
    // Высота поля, его текста и сколько ленты осталось под краем, в точках
    const fieldBox = async (text) => {
      await a.type('composer-input', text)
      await sleep(150)
      return a.eval(`(() => {
        const el = ${q('composer-input')}
        const feed = ${q('feed')}
        return {
          h: el.getBoundingClientRect().height,
          sh: el.scrollHeight,
          ch: el.clientHeight,
          below: feed.scrollHeight - feed.scrollTop - feed.clientHeight,
          feedScrolls: feed.scrollHeight > feed.clientHeight
        }
      })()`)
    }
    const lines = (n) => Array.from({ length: n }, (_, i) => 'строка ' + (i + 1)).join('\n')
    const fieldEmpty = await fieldBox('')
    const fieldOne = await fieldBox('одна строка')
    const fieldTwo = await fieldBox(lines(2))
    const fieldThree = await fieldBox(lines(3))
    const lineH = fieldThree.h - fieldTwo.h
    report.check(
      'одна строка — поле той же высоты, что пустое; каждая следующая строка добавляет высоту строки',
      Math.abs(fieldOne.h - fieldEmpty.h) < 1 && lineH >= 14 && lineH <= 32 && Math.abs(fieldTwo.h - fieldOne.h - lineH) < 1.5 && fieldThree.sh <= fieldThree.ch + 1,
      'пустое ' + fieldEmpty.h + ', 1 — ' + fieldOne.h + ', 2 — ' + fieldTwo.h + ', 3 — ' + fieldThree.h
    )
    const fieldTen = await fieldBox(lines(10))
    const fieldMany = await fieldBox(lines(30))
    const shotField = await a.shot('2-a-field-long')
    report.check(
      'десять строк видны целиком, тридцать — поле не выше десяти строк, остальное прокручивается в нём',
      Math.abs(fieldTen.h - (fieldTwo.h + 8 * lineH)) < 2 && fieldTen.sh <= fieldTen.ch + 1 && Math.abs(fieldMany.h - fieldTen.h) < 1 && fieldMany.sh > fieldMany.ch + 10 * lineH,
      '10 строк — ' + fieldTen.h + ', 30 строк — ' + fieldMany.h + ', текст ' + fieldMany.sh
    )
    report.check(
      'лента над выросшим полем осталась внизу, последнее сообщение не ушло под поле',
      fieldMany.below < 4 && shotField.colors > 8,
      'под краем ' + fieldMany.below + ' точек, лента ' + (fieldMany.feedScrolls ? 'прокручивается' : 'короче окна')
    )
    const fieldCleared = await fieldBox('')
    report.check('поле очистили — снова в одну строку', Math.abs(fieldCleared.h - fieldEmpty.h) < 1, String(fieldCleared.h))

    // ---------------------------------------------------------------
    report.step('8а. Смайлики: панель у поля ввода, вставка в место курсора, крупный вид')
    const composed = (app) => app.eval(`${q('composer-input')}.dataset.value`)
    // Где курсор в значении поля: текст до него, картинка считается своим кодом
    const caretIn = (app) =>
      app.eval(`(() => {
        const el = ${q('composer-input')}
        const pick = getSelection()
        const range = document.createRange()
        range.setStart(el, 0)
        range.setEnd(pick.focusNode, pick.focusOffset)
        const box = document.createElement('div')
        box.append(range.cloneContents())
        return [...box.childNodes].map((node) => (node.nodeType === 3 ? node.data : (node.dataset && node.dataset.code) || '')).join('').length
      })()`)
    const emojiItem = (emoji) => `[data-testid="emoji-item"][data-emoji="${emoji}"]`
    const emojiTab = (group) => `[data-testid="emoji-tab"][data-group="${group}"]`
    const panelOpen = (app) => app.has('emoji-panel')
    const panelClosed = (app) => app.waitFor(`!${q('emoji-panel')}`, 'панель смайликов закрыта', 5000).catch(() => false)
    const codes = (text) => [...text].map((c) => c.codePointAt(0).toString(16)).join(' ')

    report.check('панель смайликов закрыта, пока её не открыли', (await panelOpen(a)) === false)
    await a.click('emoji-button')
    await a.waitFor(`!!${q('emoji-panel')}`, 'панель смайликов')
    const emojiTabs = await a.eval(`document.querySelectorAll('[data-testid="emoji-tab"]').length`)
    const emojiShown = await a.eval(`document.querySelectorAll('[data-testid="emoji-item"]').length`)
    report.check('в панели восемь разделов (с 0.20.0 — и «Как в аське»), открыт первый', emojiTabs === 8 && emojiShown > 40, 'разделов ' + emojiTabs + ', смайликов в первом ' + emojiShown)

    // Живую мышь проверка не двигает. Смотрим то, от чего зависит фокус: кнопка панели отменяет нажатие мышью,
    // поэтому поле ввода остаётся в работе и курсор в нём не сбивается
    const keepsFocus = await a.eval(`(() => {
      const evt = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      ${sel(emojiItem('😀'))}.dispatchEvent(evt)
      return evt.defaultPrevented && !!${q('emoji-panel')}
    })()`)
    report.check('кнопка панели отменяет нажатие мышью: фокус остаётся в поле ввода', keepsFocus === true)

    await a.type('composer-input', 'Договорились')
    await a.clickSel(emojiItem('😀'))
    report.check('смайлик встал в конец набранного, панель осталась открытой', (await composed(a)) === 'Договорились😀' && (await panelOpen(a)), await composed(a))
    await a.eval(`(() => {
      const el = ${q('composer-input')}
      const range = document.createRange()
      range.setStart(el, 0)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    })()`)
    await a.clickSel(emojiTab('people'))
    await a.clickSel(emojiItem('👍'))
    const caretAt = await caretIn(a)
    report.check(
      'смайлик из другого раздела встал туда, где стоял курсор, курсор теперь сразу за ним',
      (await composed(a)) === '👍Договорились😀' && caretAt === '👍'.length,
      (await composed(a)) + ', курсор на ' + caretAt
    )
    const shotEmoji = await a.shot('2-a-emoji')
    report.check('снимок окна А с открытой панелью не пустой', shotEmoji.colors > 8, 'цветов ' + shotEmoji.colors)

    await a.click('composer-send')
    const mixedAtB = await b.waitMessage('👍Договорились😀')
    report.check('текст со смайликами дошёл до Б теми же знаками и нарисован обычным размером', mixedAtB !== null && !mixedAtB.emojiOnly, mixedAtB ? mixedAtB.size : '')
    report.check('после отправки панель закрылась, поле пустое', (await panelClosed(a)) === true && (await composed(a)) === '')

    await a.click('emoji-button')
    await a.clickSel(emojiTab('symbols'))
    await a.clickSel(emojiItem('🔥'))
    await a.clickSel(emojiItem('🔥'))
    await a.click('composer-send')
    const bigAtB = await b.waitMessage('🔥🔥')
    report.check(
      'сообщение из одних смайликов нарисовано у Б крупно',
      bigAtB !== null && bigAtB.emojiOnly && mixedAtB !== null && parseFloat(bigAtB.size) > parseFloat(mixedAtB.size),
      bigAtB ? bigAtB.size + ' против ' + (mixedAtB ? mixedAtB.size : '?') : ''
    )
    const previewB = await b.waitFor(`(${sel(ACTIVE_PREVIEW)} || {}).textContent === '🔥🔥'`, 'смайлики в списке чатов', 10000).catch(() => false)
    report.check('в списке чатов у Б последним сообщением стоят те же смайлики', previewB === true)

    // Сердце состоит из двух знаков: самого сердца и признака цветного вида. Берём его таким, каким оно лежит в панели
    await b.click('emoji-button')
    await b.clickSel(emojiTab('symbols'))
    const heart = await b.eval(`document.querySelector('[data-testid="emoji-item"]').dataset.emoji`)
    await b.clickSel('[data-testid="emoji-item"]')
    await b.click('composer-send')
    const heartAtA = await a.waitMessage(heart)
    report.check(
      'составной смайлик дошёл до А целым и считается одним',
      heartAtA !== null && heartAtA.emojiOnly && [...heart].length === 2,
      'знаки ' + codes(heart)
    )
    await b.send('😀😀😀😀')
    const fourAtA = await a.waitMessage('😀😀😀😀')
    report.check('четыре смайлика подряд — уже обычный размер', fourAtA !== null && !fourAtA.emojiOnly, fourAtA ? fourAtA.size : '')
    // Чёрный кот составлен из кота и чёрного квадрата: до собеседника он должен дойти одним знаком
    await b.click('emoji-button')
    await b.clickSel(emojiTab('cats'))
    const cats = await b.eval(`[...document.querySelectorAll('[data-testid="emoji-item"]')].map((el) => el.dataset.emoji)`)
    const black = cats.find((emoji) => [...emoji].length === 3) || ''
    await b.shot('2-b-emoji-cats')
    await b.clickSel(emojiItem(black))
    await b.click('composer-send')
    const blackAtA = await a.waitMessage(black)
    report.check('есть раздел с котами, чёрный кот дошёл до А целым', cats.length > 20 && blackAtA !== null && blackAtA.emojiOnly, cats.slice(0, 13).join(''))
    await a.shot('2-a-emoji-feed')

    // ---------------------------------------------------------------
    report.step('8а2. Смайлики картинками: объёмные Fluent и «аськины» коды вроде :)')
    // Смайлики сообщения картинками: какой знак, какая картинка и загрузилась ли она
    const pictured = (app, text) =>
      app.eval(`(async () => {
        const el = [...document.querySelectorAll('[data-testid="message"]')].find((m) => (m.querySelector('[data-testid="message-text"]') || {}).textContent === ${JSON.stringify(text)})
        if (!el) return null
        const spans = [...el.querySelectorAll('[data-testid="message-text"] [data-testid="emoji"]')]
        const loaded = await Promise.all(spans.map(async (span) => {
          const url = (/url\\("?([^")]+)"?\\)/.exec(span.style.backgroundImage) || [])[1]
          if (!url) return false
          const img = new Image()
          img.src = url
          return img.decode().then(() => img.naturalWidth > 0, () => false)
        }))
        return {
          emojis: spans.map((span) => span.dataset.emoji),
          kinds: spans.map((span) => (/\\.(webp|svg)/.exec(span.style.backgroundImage) || [])[1] || ''),
          loaded: loaded.every(Boolean),
          big: el.dataset.emojiOnly === 'true'
        }
      })()`)
    // С 0.26.0 панель открывается там, где её оставили: здесь — на символах. Лица — первый раздел
    const tileFluent = await a.eval(`(() => {
      ${q('emoji-button')}.click()
      return new Promise((done) => setTimeout(() => {
        document.querySelector('[data-testid="emoji-tab"][data-group="faces"]').click()
        setTimeout(() => {
          const tile = document.querySelector('[data-testid="emoji-item"][data-emoji="😀"] [data-testid="emoji"]')
          done(!!tile && /\\.webp/.test(tile.style.backgroundImage))
        }, 300)
      }, 100))
    })()`)
    const tabCount = await a.eval(`document.querySelectorAll('[data-testid="emoji-tab"]').length`)
    report.check('на плитках панели объёмные смайлики Fluent; разделов теперь восемь, восьмой — «Как в аське»', tileFluent === true && tabCount === 8 && (await a.has('emoji-panel')), 'разделов ' + tabCount)
    const mixedPic = await pictured(b, '👍Договорились😀')
    report.check(
      'у Б смайлики в тексте нарисованы картинками Fluent, сам текст тот же',
      mixedPic !== null && mixedPic.emojis.join(' ') === '👍 😀' && mixedPic.kinds.join(' ') === 'webp webp' && mixedPic.loaded,
      JSON.stringify(mixedPic)
    )
    const copied = await b.eval(`(() => {
      const el = [...document.querySelectorAll('[data-testid="message-text"]')].find((m) => m.textContent === '👍Договорились😀')
      const range = document.createRange()
      range.selectNodeContents(el)
      const pick = getSelection()
      pick.removeAllRanges()
      pick.addRange(range)
      const text = pick.toString()
      pick.removeAllRanges()
      return text
    })()`)
    report.check('выделенный текст со смайликами-картинками копируется теми же знаками', copied === '👍Договорились😀', copied)
    const previewPic = await b.eval(`(() => {
      const spans = [...document.querySelectorAll('${ACTIVE_PREVIEW} [data-testid="emoji"]')]
      return spans.length > 0 && spans.every((span) => /\\.(webp|svg)/.test(span.style.backgroundImage))
    })()`)
    report.check('в списке чатов у Б последнее сообщение тоже со смайликами-картинками', previewPic === true)

    // «Аськины» (с 0.20.1 — пиксельные): вкладка панели ставит смайлик в поле сразу картинкой, отделяя пробелами;
    // в значении поля и в сообщении — код
    const fieldState = (app) =>
      app.eval(`({ value: ${q('composer-input')}.dataset.value, pics: [...${q('composer-input')}.querySelectorAll('img')].map((img) => img.dataset.code) })`)
    await a.clickSel(emojiTab('icq'))
    const icqTiles = await a.eval(`[...document.querySelectorAll('[data-testid="emoji-item"]')].map((el) => el.dataset.emoji)`)
    await a.shot('2-a-emoji-icq')
    await a.type('composer-input', 'Привет')
    await a.clickSel(emojiItem(':)'))
    const pickedIcq = await fieldState(a)
    report.check(
      'во вкладке «Как в аське» 62 колобка; выбранный встаёт в поле картинкой через пробел, в значении — «:)»',
      icqTiles.length === 62 && icqTiles[0] === ':)' && icqTiles.includes('*SHY*') && icqTiles.includes('*LOVE*') && icqTiles.includes('*WALL*') && icqTiles.includes('*ТОРМОЗ*') && icqTiles.includes('<3') && pickedIcq.value === 'Привет :) ' && pickedIcq.pics.join() === ':)',
      JSON.stringify(pickedIcq) + ' / ' + icqTiles.length
    )
    // Набор по буквам: «:D» в поле сразу картинка. Ctrl+Z возвращает его текстом, и картинкой он уже не станет
    await a.type('composer-input', '')
    await a.eval(`(async () => {
      ${q('composer-input')}.focus()
      for (const ch of 'Ура :D') {
        document.execCommand('insertText', false, ch)
        await new Promise((done) => setTimeout(done, 15))
      }
    })()`)
    await sleep(150)
    const typedInField = await fieldState(a)
    await a.shot('2-a-field-icq')
    await a.eval(`document.execCommand('undo')`)
    await sleep(150)
    const undoneInField = await fieldState(a)
    await a.eval(`document.execCommand('insertText', false, '!')`)
    await sleep(150)
    const afterUndo = await fieldState(a)
    report.check(
      'набранное «:D» в поле сразу картинка; Ctrl+Z возвращает «:D» текстом, курсор за ним, и дальше он текстом и остаётся',
      typedInField.value === 'Ура :D' && typedInField.pics.join() === ':D' && undoneInField.value === 'Ура :D' && undoneInField.pics.length === 0 &&
        afterUndo.value === 'Ура :D!' && afterUndo.pics.length === 0,
      JSON.stringify([typedInField, undoneInField, afterUndo])
    )
    await a.type('composer-input', 'Привет :) ')
    await a.click('composer-send')
    await b.waitMessage('Привет :)')
    const icqPic = await pictured(b, 'Привет :)')
    report.check(
      'у Б код «:)» нарисован «аськиным» смайликом, текст сообщения тот же',
      icqPic !== null && icqPic.emojis.join(' ') === ':)' && icqPic.kinds.join(' ') === 'svg' && icqPic.loaded,
      JSON.stringify(icqPic)
    )
    const TYPED = 'Ок :D и ;-) *drink* *wall* но http://kot.example и 10:30 — текст'
    await b.send(TYPED)
    await a.waitMessage(TYPED)
    const typedPic = await pictured(a, TYPED)
    report.check(
      'набранные руками коды тоже становятся смайликами, а «http://» и «10:30» остаются текстом',
      typedPic !== null && typedPic.emojis.join(' ') === ':D ;-) *drink* *wall*' && typedPic.loaded,
      typedPic ? typedPic.emojis.join(' ') : ''
    )
    // Колобок двигается: кадры сменяют друг друга внутри SVG, и при обычном шрифте точка рисунка — точка экрана
    const wallPic = await a.eval(`(async () => {
      const span = [...document.querySelectorAll('[data-testid="message-text"] [data-testid="emoji"]')].find((el) => el.dataset.emoji === '*wall*')
      if (!span) return null
      const url = (/url\\("?([^")]+)"?\\)/.exec(span.style.backgroundImage) || [])[1]
      const svg = await fetch(url).then((r) => r.text())
      const box = span.getBoundingClientRect()
      return { frames: (svg.match(/<animate /g) || []).length, width: Math.round(box.width), height: Math.round(box.height) }
    })()`)
    report.check(
      '«*WALL*» — колобок бьётся головой о стену (восемь кадров), 31×21 точка',
      wallPic !== null && wallPic.frames === 8 && wallPic.width === 31 && wallPic.height === 21,
      JSON.stringify(wallPic)
    )
    await b.send(':) :(')
    await a.waitMessage(':) :(')
    const bigIcq = await pictured(a, ':) :(')
    report.check('сообщение из одних «аськиных» смайликов, до трёх, тоже крупное', bigIcq !== null && bigIcq.big && bigIcq.emojis.length === 2, JSON.stringify(bigIcq))
    await b.send('Тает 🫠')
    await a.waitMessage('Тает 🫠')
    const notInSet = await pictured(a, 'Тает 🫠')
    report.check('смайлик, которого нет в наборе, рисует Windows: картинкой он не подменяется', notInSet !== null && notInSet.emojis.length === 0)
    await a.shot('2-a-emoji-pictures')
    // Вставили тысячи смайликов: картинок не больше 200, остальное текстом, и поле не замирает ни при вставке, ни при очистке
    const flood = await a.eval(`(async () => {
      const el = ${q('composer-input')}
      const text = ':) 😺 '.repeat(1500).trim()
      const transfer = new DataTransfer()
      transfer.setData('text/plain', text)
      el.focus()
      const at = performance.now()
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }))
      await new Promise((done) => setTimeout(done, 50))
      const whole = el.dataset.value === text
      const pics = el.querySelectorAll('img').length
      document.execCommand('selectAll')
      document.execCommand('delete')
      await new Promise((done) => setTimeout(done, 50))
      return { whole, pics, empty: el.dataset.value === '', took: Math.round(performance.now() - at) }
    })()`)
    report.check(
      'тысячи смайликов вставляются в поле целиком, картинками — первые 200, и окно от этого не замирает',
      flood.whole && flood.pics === 200 && flood.empty && flood.took < 5000,
      JSON.stringify(flood)
    )

    // Стикеры: второй раздел той же панели (с 0.26.0 разделов три: эмодзи, стикеры, гифки). Нажатие отправляет сразу,
    // набранное в поле остаётся
    const STICKER = '\u{1F431} Стикер: '
    await a.type('composer-input', 'недописанное')
    await a.click('emoji-button')
    await a.clickSel('[data-testid="panel-section"][data-section="stickers"]')
    await a.click('sticker-tab')
    const tiles = await a.waitFor(
      `(() => {
        const all = [...document.querySelectorAll('[data-testid="sticker-item"]')]
        const images = all.map((el) => el.querySelector('img'))
        if (all.length === 0 || !images.every((img) => img.complete)) return null
        return { count: all.length, loaded: images.every((img) => img.naturalWidth > 0), titles: new Set(all.map((el) => el.title)).size, sources: new Set(images.map((img) => img.src)).size }
      })()`,
      'стикеры в панели'
    )
    report.check(
      'во вкладке 28 разных стикеров, все рисунки открылись',
      tiles.count === 28 && tiles.loaded && tiles.titles === 28 && tiles.sources === 28,
      JSON.stringify(tiles)
    )
    await a.shot('2-a-stickers')
    await a.clickSel('[data-testid="sticker-item"][data-sticker="hello"]')
    const helloAtB = await b.waitSticker('hello')
    report.check(
      'стикер ушёл одним нажатием и дошёл до Б рисунком, без пузыря',
      helloAtB !== null && helloAtB.loaded && helloAtB.width > 150 && helloAtB.background === 'rgba(0, 0, 0, 0)' && helloAtB.alt === 'Стикер «Привет»',
      JSON.stringify(helloAtB)
    )
    report.check(
      'панель закрылась, а набранный текст остался в поле',
      (await panelClosed(a)) === true && (await composed(a)) === 'недописанное' && (await a.waitSticker('hello')) !== null
    )
    const wire = await b.eval(`window.bridge.request('feed.read', { id: ${q('chat')}.dataset.chatId, limit: 1, before: null }).then((r) => r.result.entries[0])`)
    const previewSticker = await b.waitFor(`(${sel(ACTIVE_PREVIEW)} || {}).textContent === ${JSON.stringify(STICKER + 'Привет')}`, 'стикер в списке чатов', 10000).catch(() => false)
    report.check('по сети идёт обычный текст, он же стоит в списке чатов: прежняя версия покажет слова', wire.text === STICKER + 'Привет' && wire.image === null && previewSticker === true, wire.text)
    await a.type('composer-input', '')
    await b.send(STICKER + 'Привет всем')
    await b.send(STICKER + 'Космос')
    const around = await a.waitMessage(STICKER + 'Привет всем')
    const strange = await a.waitMessage(STICKER + 'Космос')
    report.check('слова вокруг и незнакомый стикер показаны текстом', around !== null && around.sticker === null && strange !== null && strange.sticker === null)
    await b.click('emoji-button')
    await b.clickSel('[data-testid="panel-section"][data-section="stickers"]')
    await b.click('sticker-tab')
    await b.clickSel('[data-testid="sticker-item"][data-sticker="box"]')
    const boxAtA = await a.waitSticker('box')
    report.check('стикер от Б дошёл до А', boxAtA !== null && boxAtA.loaded)

    // Второй набор, с Бусей: своя вкладка рядом с манулом
    await b.click('emoji-button')
    await b.clickSel('[data-testid="panel-section"][data-section="stickers"]')
    await b.clickSel('[data-testid="sticker-tab"][data-set="busya"]')
    const busya = await b.waitFor(
      `(() => {
        const panel = ${q('emoji-panel')}
        const all = [...document.querySelectorAll('[data-testid="sticker-item"]')]
        const images = all.map((el) => el.querySelector('img'))
        if (!panel || panel.dataset.set !== 'busya' || all.length === 0 || !images.every((img) => img.complete)) return null
        return {
          count: all.length,
          loaded: images.every((img) => img.naturalWidth > 0),
          ids: all.every((el) => el.dataset.sticker.startsWith('busya-')),
          titles: new Set(all.map((el) => el.title)).size,
          tabs: [...document.querySelectorAll('[data-testid="sticker-tab"]')].map((el) => el.dataset.set).join()
        }
      })()`,
      'стикеры Буси в панели'
    )
    report.check(
      'вторая вкладка стикеров — Буся: сорок шесть своих рисунков, все открылись; третья — «Мои»',
      busya.count === 46 && busya.loaded && busya.ids && busya.titles === 46 && busya.tabs === 'manul,busya,own',
      JSON.stringify(busya)
    )
    await b.shot('2-b-stickers-busya')
    await b.clickSel('[data-testid="sticker-item"][data-sticker="busya-loaf"]')
    const loafAtA = await a.waitSticker('busya-loaf')
    const loafWire = await a.eval(`window.bridge.request('feed.read', { id: ${q('chat')}.dataset.chatId, limit: 1, before: null }).then((r) => r.result.entries[0].text)`)
    report.check(
      'стикер Буси дошёл до А рисунком, по сети — словами «Буся-буханка»',
      loafAtA !== null && loafAtA.loaded && loafAtA.alt === 'Стикер «Буся-буханка»' && loafWire === STICKER + 'Буся-буханка',
      JSON.stringify(loafAtA) + ' ' + loafWire
    )
    await a.shot('2-a-sticker-feed')

    await a.click('emoji-button')
    await a.waitFor(`!!${q('emoji-panel')}`, 'панель смайликов')
    await a.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const closedByKey = await panelClosed(a)
    await a.click('emoji-button')
    await a.waitFor(`!!${q('emoji-panel')}`, 'панель смайликов')
    await a.eval(`${q('feed')}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`)
    const closedByClick = await panelClosed(a)
    report.check('панель закрывается клавишей Esc и нажатием мимо неё', closedByKey === true && closedByClick === true, 'Esc: ' + closedByKey + ', мимо: ' + closedByClick)

    await stop(a)
    await stop(b)
    a = launch('a')
    await a.ready
    await a.click('chat-item')
    const keptBig = await a.waitMessage('🔥🔥')
    const keptHeart = await a.waitMessage(heart)
    report.check(
      'после перезапуска смайлики читаются с диска теми же знаками',
      keptBig !== null && keptBig.emojiOnly && keptHeart !== null && (await a.waitMessage('👍Договорились😀')) !== null
    )
    const keptSticker = await a.waitSticker('hello')
    report.check('и стикеры тоже', keptSticker !== null && keptSticker.loaded && (await a.waitSticker('box')) !== null)
    await stop(a)

    // ---------------------------------------------------------------
    report.step('8б. Картинки: выбор файла, отправка, показ у собеседника')
    const MARK = 'PLACE-AND-CAMERA-MARK'
    // Значок картинки в списке чатов: рамка и признак цветного вида
    const FRAME = '\u{1F5BC}\u{FE0F}'
    // Файл рисуется в самой странице и кладётся в поле выбора: окно выбора файла проверка открыть не может.
    // Дальше всё идёт тем же путём, что и у человека. Возвращает сведения об исходном файле
    //   flat    PNG 800×600 из двух цветов: по ним видно, что до собеседника дошли те же точки
    //   camera  JPEG 3000×2000, внутри, как у снимка с камеры, лежат сведения о съёмке (метка MARK)
    //   noise   PNG 1600×1200 из шума: несколько мегабайт
    //   gif     GIF в одну точку
    //   text    текстовый файл
    //   broken  файл с расширением картинки и мусором внутри
    const FILES = `
      const two = (width, height) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#1e88e5'
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle = '#ffb300'
        ctx.fillRect(width / 4, height / 4, width / 2, height / 2)
        return canvas
      }
      const blobOf = (canvas, type) => new Promise((done) => canvas.toBlob(done, type, 0.9))
      const make = {
        flat: async () => new File([await blobOf(two(800, 600), 'image/png')], 'flat.png', { type: 'image/png' }),
        camera: async () => {
          const jpeg = new Uint8Array(await (await blobOf(two(3000, 2000), 'image/jpeg')).arrayBuffer())
          // Блок сведений о съёмке (Exif) сразу за началом файла, как его пишет камера
          const body = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...new TextEncoder().encode('${MARK}')]
          const exif = new Uint8Array([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body])
          return new File([jpeg.slice(0, 2), exif, jpeg.slice(2)], 'camera.jpg', { type: 'image/jpeg' })
        },
        noise: async () => {
          const canvas = document.createElement('canvas')
          canvas.width = 1600
          canvas.height = 1200
          const ctx = canvas.getContext('2d')
          const image = ctx.createImageData(1600, 1200)
          for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256)
          ctx.putImageData(image, 0, 0)
          return new File([await blobOf(canvas, 'image/png')], 'noise.png', { type: 'image/png' })
        },
        gif: async () =>
          new File(
            [new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 255, 255, 255, 0, 0, 0, 33, 249, 4, 0, 0, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59])],
            'dot.gif',
            { type: 'image/gif' }
          ),
        text: async () => new File(['просто текст'], 'note.txt', { type: 'text/plain' }),
        broken: async () => new File([new Uint8Array(500).fill(7)], 'broken.png', { type: 'image/png' })
      }
      const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
      const about = async (file) => {
        const bytes = new Uint8Array(await file.arrayBuffer())
        return { size: bytes.length, hash: await sha(bytes), marked: new TextDecoder('latin1').decode(bytes).includes('${MARK}') }
      }
    `
    const attach = (app, kind) =>
      app.eval(`(async () => {
        ${FILES}
        const file = await make.${kind}()
        const transfer = new DataTransfer()
        transfer.items.add(file)
        const input = ${q('picture-input')}
        input.files = transfer.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
        return about(file)
      })()`)
    const draftOf = (app) =>
      app.eval(`(() => {
        const el = ${q('picture-draft')}
        if (!el) return null
        const img = el.querySelector('img')
        return {
          mime: el.dataset.mime,
          width: Number(el.dataset.width),
          height: Number(el.dataset.height),
          size: Number(el.dataset.size),
          reduced: el.dataset.reduced === 'true',
          preview: img.complete ? img.naturalWidth + 'x' + img.naturalHeight : null
        }
      })()`)
    const waitDraft = async (app) => {
      await app.waitFor(`(() => { const el = ${q('picture-draft')}; return !!el && el.querySelector('img').complete })()`, 'картинка над полем ввода', 20000).catch(() => false)
      return draftOf(app)
    }
    const noDraft = (app) => app.waitFor(`!${q('picture-draft')}`, 'картинка убрана', 10000).catch(() => false)
    // Картинка в сообщении с таким текстом: как она нарисована и какие в ней точки
    const pictureOf = (app, text) =>
      app.eval(`(() => {
        const el = [...document.querySelectorAll('[data-testid="message"][data-picture="true"]')]
          .reverse()
          .find((m) => m.querySelector('[data-testid="message-text"]').textContent === ${JSON.stringify(text)})
        if (!el) return null
        const box = el.querySelector('[data-testid="message-picture"]')
        const img = box.querySelector('img')
        const out = {
          mine: el.dataset.mine === 'true',
          state: box.dataset.state,
          mime: box.dataset.mime,
          declared: box.dataset.width + 'x' + box.dataset.height,
          shown: box.clientWidth + 'x' + box.clientHeight,
          note: (box.querySelector('[data-testid="picture-note"]') || {}).textContent || null,
          natural: null,
          center: null,
          corner: null
        }
        if (img && img.complete && img.naturalWidth > 0) {
          out.natural = img.naturalWidth + 'x' + img.naturalHeight
          const canvas = document.createElement('canvas')
          canvas.width = img.naturalWidth
          canvas.height = img.naturalHeight
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0)
          const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3).join(',')
          out.center = at(canvas.width >> 1, canvas.height >> 1)
          out.corner = at(2, 2)
        }
        return out
      })()`)
    const waitPicture = async (app, text, test, timeout = 40000) => {
      const started = Date.now()
      let last = null
      while (Date.now() - started < timeout) {
        last = await pictureOf(app, text)
        if (last !== null && test(last)) return last
        await sleep(200)
      }
      return last
    }
    const shownWhole = (p) => p.state === 'ready' && p.natural !== null
    // Байты картинки так, как их отдаёт окну ядро этого экземпляра
    const storedOf = (app, text) =>
      app.eval(`(async () => {
        ${FILES}
        const id = ${q('chat')}.dataset.chatId
        const page = (await window.bridge.request('feed.read', { id, limit: 100, before: null })).result
        const entry = page.entries.filter((m) => m.image !== null && m.text === ${JSON.stringify(text)}).pop()
        if (!entry) return null
        const reply = await window.bridge.request('picture.read', { id, pos: entry.pos })
        if (!reply.ok || reply.result === null) return null
        const bytes = Uint8Array.from(atob(reply.result.data), (c) => c.charCodeAt(0))
        return { mime: reply.result.mime, declared: entry.image.size, ...(await about(new Blob([bytes]))) }
      })()`)
    const previewIs = (app, text) =>
      app.waitFor(`(${sel(ACTIVE_PREVIEW)} || {}).textContent === ${JSON.stringify(text)}`, 'строка в списке чатов', 10000).catch(() => false)
    const sendOff = (app) => app.eval(`${q('composer-send')}.disabled === true`)
    const chatError = (app) => app.waitFor(`(${q('chat-error')} || {}).textContent`, 'сообщение об ошибке', 10000).catch(() => '')

    a = launch('a')
    b = launch('b')
    await a.ready
    await b.ready
    await a.click('chat-item')
    await b.click('chat-item')
    await a.waitMessage('🔥🔥')
    await b.waitMessage('🔥🔥')
    report.check('кнопка картинки есть, выбранной картинки нет', (await a.has('picture-button')) && !(await a.has('picture-draft')))

    const flatFile = await attach(a, 'flat')
    const flatDraft = await waitDraft(a)
    report.check(
      'выбранная картинка встала над полем ввода: PNG 800×600, не уменьшена, видна',
      flatDraft !== null && flatDraft.mime === 'image/png' && flatDraft.width === 800 && flatDraft.height === 600 && !flatDraft.reduced && flatDraft.preview === '800x600',
      JSON.stringify(flatDraft) + ', исходный файл ' + flatFile.size + ' байт'
    )
    report.check('с картинкой «Отправить» работает и без текста', (await sendOff(a)) === false)
    await a.type('composer-input', 'Вид из окна')
    const shotDraft = await a.shot('2-a-picture-draft')
    report.check('снимок окна А с выбранной картинкой не пустой', shotDraft.colors > 8, 'цветов ' + shotDraft.colors)
    await a.click('composer-send')
    const ownPicture = await waitPicture(a, 'Вид из окна', shownWhole)
    report.check(
      'у А картинка с подписью стоит в ленте как своя и открывается с диска',
      ownPicture !== null && shownWhole(ownPicture) && ownPicture.mine && ownPicture.natural === '800x600',
      JSON.stringify(ownPicture)
    )
    report.check('после отправки полоска с картинкой убрана, поле пустое', (await noDraft(a)) === true && (await composed(a)) === '')

    const atPeer = await waitPicture(b, 'Вид из окна', shownWhole)
    report.check(
      'у Б она нарисована чужой, с подписью, под неё отведено 320×240',
      atPeer !== null && shownWhole(atPeer) && !atPeer.mine && atPeer.natural === '800x600' && atPeer.shown === '320x240' && atPeer.mime === 'image/png',
      JSON.stringify(atPeer)
    )
    report.check(
      'точки у Б те же, что нарисовал А: жёлтая середина, синий угол',
      atPeer !== null && atPeer.center === '255,179,0' && atPeer.corner === '30,136,229',
      atPeer ? 'середина ' + atPeer.center + ', угол ' + atPeer.corner : ''
    )
    report.check('в списке чатов у Б картинка с подписью', (await previewIs(b, FRAME + ' Вид из окна')) === true)

    // Снимок с камеры: большой и со сведениями о съёмке внутри файла
    const cameraFile = await attach(a, 'camera')
    const cameraDraft = await waitDraft(a)
    report.check(
      'снимок 3000×2000 уменьшен до 2048×1365 и уходит как JPEG',
      cameraDraft !== null && cameraDraft.reduced && cameraDraft.width === 2048 && cameraDraft.height === 1365 && cameraDraft.mime === 'image/jpeg',
      JSON.stringify(cameraDraft) + ', исходный файл ' + cameraFile.size + ' байт'
    )
    await a.click('composer-send')
    const cameraAtPeer = await waitPicture(b, '', shownWhole)
    report.check(
      'картинка без подписи дошла до Б в уменьшенном виде',
      cameraAtPeer !== null && shownWhole(cameraAtPeer) && cameraAtPeer.natural === '2048x1365' && cameraAtPeer.mime === 'image/jpeg',
      JSON.stringify(cameraAtPeer)
    )
    const cameraStored = await storedOf(b, '')
    report.check(
      'сведений о съёмке в дошедшем файле нет, хотя в исходном они были',
      cameraFile.marked === true && cameraStored !== null && cameraStored.marked === false && cameraStored.size === cameraStored.declared,
      cameraStored ? 'у Б ' + cameraStored.size + ' байт' : ''
    )
    report.check('в списке чатов без подписи стоит слово «Картинка»', (await previewIs(b, FRAME + ' Картинка')) === true && (await previewIs(a, 'Вы: ' + FRAME + ' Картинка')) === true)

    // Большой PNG: уходит как JPEG. Заодно кнопка «Убрать»
    const noiseFile = await attach(a, 'noise')
    const noiseDraft = await waitDraft(a)
    report.check(
      'PNG в несколько мегабайт превращён в JPEG того же размера в точках',
      noiseDraft !== null && noiseFile.size > 2 * 1024 * 1024 && noiseDraft.mime === 'image/jpeg' && noiseDraft.width === 1600 && !noiseDraft.reduced && noiseDraft.size < noiseFile.size,
      noiseDraft ? 'было ' + noiseFile.size + ' байт, стало ' + noiseDraft.size : ''
    )
    await a.click('picture-remove')
    report.check(
      '«Убрать» снимает картинку, отправлять становится нечего: на месте «Отправить» — запись голосового',
      (await noDraft(a)) === true && (await a.waitFor(`!!${q('voice-record')} && !${q('composer-send')}`, 'микрофон на месте кнопки', 5000).catch(() => false)) === true
    )

    // GIF не перерисовывается
    const gifFile = await attach(b, 'gif')
    const gifDraft = await waitDraft(b)
    await b.type('composer-input', 'гифка')
    await b.click('composer-send')
    const gifAtPeer = await waitPicture(a, 'гифка', shownWhole)
    const gifStored = await storedOf(a, 'гифка')
    report.check(
      'GIF от Б дошёл до А как есть, байт в байт',
      gifDraft !== null && gifDraft.mime === 'image/gif' && gifAtPeer !== null && shownWhole(gifAtPeer) && gifStored !== null && gifStored.hash === gifFile.hash && gifStored.mime === 'image/gif',
      gifStored ? gifStored.size + ' байт' : ''
    )

    // Не картинки уходят файлами (с 0.17.0)
    const fileDraft = (app) => app.waitFor(`(${q('file-draft')} || { dataset: {} }).dataset.name || ''`, 'файл над полем ввода', 10000).catch(() => '')
    const noFileDraft = (app) => app.waitFor(`!${q('file-draft')}`, 'файл убран', 10000).catch(() => false)
    await attach(a, 'text')
    const textDraft = await fileDraft(a)
    report.check('текстовый файл встаёт над полем как файл, а не картинка', textDraft === 'note.txt' && !(await a.has('picture-draft')), textDraft)
    await a.click('picture-remove')
    await noFileDraft(a)
    await attach(a, 'broken')
    const brokenDraft = await fileDraft(a)
    report.check('файл с мусором под видом картинки тоже уходит файлом', brokenDraft === 'broken.png' && !(await a.has('picture-draft')), brokenDraft)
    await a.click('picture-remove')
    await noFileDraft(a)

    // Вставка из буфера обмена
    const pasted = await a.eval(`(async () => {
      ${FILES}
      const transfer = new DataTransfer()
      transfer.items.add(await make.flat())
      const evt = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
      ${q('composer-input')}.dispatchEvent(evt)
      return evt.defaultPrevented
    })()`)
    const pastedDraft = await waitDraft(a)
    report.check('картинка из буфера обмена встаёт над полем так же, как выбранная', pasted === true && pastedDraft !== null && pastedDraft.width === 800, JSON.stringify(pastedDraft))
    await a.click('picture-remove')
    await noDraft(a)

    // Бросок мышью на чат. Над чатом тащат то картинку, то другой файл, то выделенный текст
    const drag = (app, kinds, type, where) =>
      app.eval(`(async () => {
        ${FILES}
        const transfer = new DataTransfer()
        for (const kind of ${JSON.stringify(kinds)}) {
          if (kind === 'words') transfer.setData('text/plain', 'выделенный текст')
          else transfer.items.add(await make[kind]())
        }
        const evt = new DragEvent('${type}', { dataTransfer: transfer, bubbles: true, cancelable: true })
        ${where === 'zone' ? q('picture-drop') : q('feed')}.dispatchEvent(evt)
        return evt.defaultPrevented
      })()`)
    const dropState = (app) =>
      app.eval(`(() => {
        const el = ${q('picture-drop')}
        if (!el) return null
        return { shown: getComputedStyle(el).display !== 'none', dragged: el.dataset.dragged || null, blocked: el.dataset.blocked === 'true', text: (${q('picture-drop-text')} || {}).textContent || '' }
      })()`)
    const dropShown = (app, dragged) =>
      app.waitFor(`(() => { const el = ${q('picture-drop')}; return !!el && el.dataset.dragged === '${dragged}' && getComputedStyle(el).display !== 'none' })()`, 'подсказка над чатом', 5000).catch(() => false)
    const dropHidden = (app) =>
      app.waitFor(`(() => { const el = ${q('picture-drop')}; return !!el && getComputedStyle(el).display === 'none' })()`, 'подсказка убрана', 5000).catch(() => false)

    const wordsTaken = await drag(a, ['words'], 'dragenter', 'feed')
    await sleep(300)
    const wordsState = await dropState(a)
    report.check('выделенный текст над чатом подсказку не вызывает', wordsTaken === false && wordsState !== null && !wordsState.shown, JSON.stringify(wordsState))

    await drag(a, ['flat'], 'dragenter', 'feed')
    const overShown = await dropShown(a, 'picture')
    const overState = await dropState(a)
    const shotDrop = await a.shot('2-a-picture-drop')
    await drag(a, ['flat'], 'dragleave', 'zone')
    report.check(
      'картинка над лентой: чат накрывает подсказка, уходит вместе с курсором',
      overShown && /Отпустите/.test(overState.text) && !overState.blocked && (await dropHidden(a)),
      JSON.stringify(overState)
    )
    report.check('снимок окна А с подсказкой не пустой', shotDrop.colors > 8, 'цветов ' + shotDrop.colors)

    await drag(a, ['flat'], 'dragenter', 'feed')
    await dropShown(a, 'picture')
    const dropTaken = await drag(a, ['flat'], 'drop', 'zone')
    const droppedDraft = await waitDraft(a)
    report.check(
      'брошенная картинка встаёт над полем так же, как выбранная',
      dropTaken === true && droppedDraft !== null && droppedDraft.width === 800 && (await dropHidden(a)),
      JSON.stringify(droppedDraft)
    )
    await a.click('picture-remove')
    await noDraft(a)

    await drag(a, ['text'], 'dragenter', 'feed')
    const fileShown = await dropShown(a, 'file')
    const fileState = await dropState(a)
    await drag(a, ['text'], 'drop', 'zone')
    const droppedFile = await fileDraft(a)
    report.check(
      'не картинку окно отличает ещё над чатом и прикладывает файлом',
      fileShown && /приложить файл/.test(fileState.text) && droppedFile === 'note.txt' && !(await a.has('picture-draft')),
      fileState.text + ' | ' + droppedFile
    )
    await a.click('picture-remove')
    await noFileDraft(a)

    // Пока правят сообщение, картинку не приложить ни скрепкой, ни броском
    await a.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))`)
    const editing = await a.waitFor(`(${q('compose-target')} || { dataset: {} }).dataset.kind === 'edit'`, 'правка своего сообщения', 5000).catch(() => false)
    await drag(a, ['flat'], 'dragenter', 'feed')
    await dropShown(a, 'picture')
    const blockedState = await dropState(a)
    await drag(a, ['flat'], 'drop', 'zone')
    await sleep(500)
    report.check(
      'во время правки подсказка объясняет, почему нельзя, и бросок ничего не прикладывает',
      editing === true && blockedState.blocked && /правите/.test(blockedState.text) && !(await a.has('picture-draft')) && (await dropHidden(a)),
      JSON.stringify(blockedState)
    )
    await a.click('compose-target-cancel')
    await a.waitFor(`!${q('compose-target')}`, 'правка отменена', 5000).catch(() => false)

    // Крупный вид
    const openZoom = `[...document.querySelectorAll('[data-testid="message-picture"] img')][0].click()`
    await b.eval(openZoom)
    const zoomed = await b
      .waitFor(`(() => { const el = ${q('lightbox')}; return !!el && el.querySelector('img').naturalWidth })()`, 'картинка во всё окно', 10000)
      .catch(() => 0)
    const shotZoom = await b.shot('2-b-picture-zoom')
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const zoomClosedByKey = await b.waitFor(`!${q('lightbox')}`, 'крупный вид закрыт', 5000).catch(() => false)
    await b.eval(openZoom)
    await b.waitFor(`!!${q('lightbox')}`, 'картинка во всё окно', 5000).catch(() => false)
    await b.click('lightbox')
    const zoomClosedByClick = await b.waitFor(`!${q('lightbox')}`, 'крупный вид закрыт', 5000).catch(() => false)
    report.check(
      'нажатие на картинку открывает её во всё окно; закрывается клавишей Esc и нажатием',
      zoomed === 800 && zoomClosedByKey === true && zoomClosedByClick === true && shotZoom.colors > 2,
      'ширина ' + zoomed + ', Esc: ' + zoomClosedByKey + ', нажатие: ' + zoomClosedByClick
    )

    // Увеличение (с 0.31.0): колёсиком к указателю, мышью — в сторону, щелчком — обратно целиком. Плавность проматываем:
    // нужны места, где картинка встала
    await b.eval(openZoom)
    await b.waitFor(`!!${q('lightbox')}`, 'картинка во всё окно', 5000).catch(() => false)
    const big = await b.eval(`(async () => {
      const box = ${q('lightbox')}
      const img = box.querySelector('img')
      const place = async () => {
        await new Promise((done) => setTimeout(done, 80))
        for (const one of img.getAnimations()) one.finish()
        const { left, top, right, bottom, width, height } = img.getBoundingClientRect()
        return { left, top, right, bottom, width, height }
      }
      const point = (type, x, y, buttons) => box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX: x, clientY: y }))
      const lead = (dx, dy) => {
        const [x, y] = [innerWidth / 2, innerHeight / 2]
        point('pointerdown', x, y, 1)
        point('pointermove', x + dx / 2, y + dy / 2, 1)
        point('pointermove', x + dx, y + dy, 1)
        point('pointerup', x + dx, y + dy, 0)
        box.click()
      }
      const whole = await place()
      const at = [whole.left + whole.width / 4, whole.top + whole.height / 4]
      for (let i = 0; i < 4; i++) img.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, clientX: at[0], clientY: at[1] }))
      const near = await place()
      lead(-60, -40)
      const led = await place()
      lead(5000, 5000)
      const edge = await place()
      return { whole, at, near, led, edge, screen: [innerWidth, innerHeight] }
    })()`)
    const shotNear = await b.shot('2-b-picture-near')
    await b.click('lightbox')
    const backWhole = await b.eval(`(async () => {
      await new Promise((done) => setTimeout(done, 80))
      const box = ${q('lightbox')}
      return box !== null && box.querySelector('img').style.transform === ''
    })()`)
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }))`)
    const byKey = await b.waitFor(`/scale\\(1\\.25\\)/.test((${q('lightbox')} || document.body).querySelector('img').style.transform)`, 'увеличена клавишей', 5000).catch(() => false)
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const nearClosedByKey = await b.waitFor(`!${q('lightbox')}`, 'крупный вид закрыт', 5000).catch(() => false)
    const same = (a, b) => Math.abs(a - b) < 1.5
    report.check(
      'колёсико увеличивает место под указателем: оно под ним и остаётся',
      same(big.near.width, big.whole.width * 1.25 ** 4) &&
        same((big.at[0] - big.near.left) / big.near.width * 1000, 250) &&
        same((big.at[1] - big.near.top) / big.near.height * 1000, 250) &&
        shotNear.colors > 2,
      JSON.stringify([big.whole, big.near])
    )
    report.check(
      'увеличенную картинку ведут мышью, и её край внутрь окна не заходит',
      same(big.led.left, big.near.left - 60) && same(big.led.top, big.near.top - 40) && same(big.edge.left, 0) && same(big.edge.top, 0),
      JSON.stringify([big.led, big.edge, big.screen])
    )
    report.check('щелчок возвращает её целиком и не закрывает; «+» увеличивает, Esc закрывает сразу', backWhole === true && byKey === true && nearClosedByKey === true, [backWhole, byKey, nearClosedByKey].join())

    // Скопировать и сохранить картинку (с 0.22.0): кнопками и меню в крупном виде и из меню сообщения.
    // Буфер обмена и окно «Сохранить как…» подставные
    {
      const seen = () => b.command({ cmd: 'files' })
      const firstPicture = `[...document.querySelectorAll('[data-testid="message-picture"] img')][0]`
      const original = await b.eval(`(async () => {
        const message = ${firstPicture}.closest('[data-testid="message"]')
        const { result } = await window.bridge.request('picture.read', { id: ${q('chat')}.dataset.chatId, pos: Number(message.dataset.pos) })
        return { mime: result.mime, data: result.data, width: ${firstPicture}.naturalWidth, height: ${firstPicture}.naturalHeight }
      })()`)
      const bytes = Buffer.from(original.data, 'base64')
      const noteIs = (text) => b.waitFor(`(${q('picture-view-note')} || {}).textContent === ${JSON.stringify(text)}`, text, 10000).catch(() => false)
      const copies = async (count) => {
        for (let i = 0; i < 60 && (await seen()).copied.length < count; i++) await sleep(150)
        return (await seen()).copied
      }
      const savedFiles = async () => {
        const dir = path.join((await seen()).downloads, 'saved')
        return fs.existsSync(dir) ? fs.readdirSync(dir).map((name) => path.join(dir, name)) : []
      }
      const rightClick = async () => {
        await b.eval(`${q('lightbox')}.querySelector('img').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 420, clientY: 300 }))`)
        return b.waitFor(`!!${q('picture-menu')} && [...${q('picture-menu')}.querySelectorAll('button')].map((el) => el.textContent).join()`, 'меню картинки', 5000).catch(() => '')
      }

      await b.eval(openZoom)
      await b.click('picture-view-copy')
      const copiedByButton = await noteIs('Картинка скопирована')
      const first = (await copies(1))[0] || {}
      report.check(
        'открытая картинка: кнопка «Копировать» кладёт её в буфер обмена целиком и говорит об этом, картинка не закрывается',
        copiedByButton === true && first.width === original.width && first.height === original.height && (await b.has('lightbox')),
        JSON.stringify(first)
      )

      const items = await rightClick()
      await b.shot('2-b-picture-menu')
      await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
      const menuOnly = await b.waitFor(`!${q('picture-menu')} && !!${q('lightbox')}`, 'закрылось только меню', 5000).catch(() => false)
      await rightClick()
      await b.eval(`(() => {
        for (const type of ['mousedown', 'mouseup', 'click']) ${q('lightbox')}.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
      })()`)
      await sleep(300)
      const menuOnlyByClick = !(await b.has('picture-menu')) && (await b.has('lightbox'))
      report.check(
        'правой кнопкой по ней — меню «Копировать картинку», «Сохранить как…»; Esc и нажатие мимо закрывают сначала меню, а не картинку',
        items === 'Копировать картинку,Сохранить как…' && menuOnly === true && menuOnlyByClick,
        items + ' / ' + menuOnly + ' / ' + menuOnlyByClick
      )

      await rightClick()
      await b.click('picture-menu-save')
      const savedNote = await noteIs('Картинка сохранена')
      const [file] = await savedFiles()
      report.check(
        '«Сохранить как…» пишет те же байты; в имени время сообщения и верное расширение',
        savedNote === true && file !== undefined && /^Kot \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.(jpg|png|gif)$/.test(path.basename(file)) && fs.readFileSync(file).equals(bytes),
        file && path.basename(file)
      )
      await b.click('lightbox')
      await b.waitFor(`!${q('lightbox')}`, 'крупный вид закрыт', 5000)

      // То же из меню сообщения; у анимации копируется первый кадр, а сохраняется она целиком
      const menuOf = (selector) => b.eval(`document.querySelector('${selector}').closest('[data-testid="message"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 420, clientY: 200 }))`)
      const gif = '[data-testid="message-picture"][data-mime="image/gif"][data-state="ready"]'
      await menuOf(gif)
      await b.click('menu-copy-picture')
      const second = (await copies(2))[1] || {}
      await menuOf(gif)
      await b.click('menu-save-picture')
      for (let i = 0; i < 60 && !(await savedFiles()).some((one) => one.endsWith('.gif')); i++) await sleep(150)
      const savedGif = (await savedFiles()).find((one) => one.endsWith('.gif'))
      const gifSize = await b.eval(`(({ width, height }) => [Number(width), Number(height)])(document.querySelector('${gif}').dataset)`)
      report.check(
        'в меню сообщения с картинкой — то же; GIF копируется кадром, а сохраняется анимацией',
        second.width === gifSize[0] && second.height === gifSize[1] && savedGif !== undefined && fs.readFileSync(savedGif).subarray(0, 4).toString() === 'GIF8',
        JSON.stringify(second) + ' ' + (savedGif && path.basename(savedGif))
      )
    }

    // Файл, который начинается как PNG 200 × 100, а дальше мусор: ядро его принимает (оно читает только заголовок),
    // а окно показать не может. Отправляем мимо окна, как это сделало бы изменённое приложение
    const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 200, 0, 0, 0, 100, 8, 6, 0, 0, 0]
    const junk = Buffer.concat([Buffer.from(head), crypto.randomBytes(900)]).toString('base64')
    await a.eval(`window.bridge.request('picture.send', { id: ${q('chat')}.dataset.chatId, data: '${junk}', mime: 'image/png', width: 200, height: 100, text: 'битая' })`)
    const unreadable = (p) => p.state === 'bad' && /не удалось прочитать/.test(p.note || '')
    const junkAtA = await waitPicture(a, 'битая', unreadable, 20000)
    const junkAtB = await waitPicture(b, 'битая', unreadable, 20000)
    report.check(
      'картинку, которая не открывается, оба окна так и подписывают; лента не ломается',
      junkAtA !== null && unreadable(junkAtA) && junkAtB !== null && unreadable(junkAtB) && (await b.waitMessage('гифка')) !== null,
      JSON.stringify(junkAtB)
    )
    const shotPictures = await b.shot('2-b-picture-feed')
    report.check('снимок окна Б с картинками не пустой', shotPictures.colors > 8, 'цветов ' + shotPictures.colors)

    // ---------------------------------------------------------------
    report.step('8б1. Файлы и голосовые')
    const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
    // Файл в ленте с этим именем: состояние, сколько скачано, подпись под именем
    const fileOf = (app, name) =>
      app.eval(`(() => {
        const el = [...document.querySelectorAll('[data-testid="message-file"]')].reverse().find((one) => one.dataset.name === ${JSON.stringify(name)})
        if (!el) return null
        const bubble = el.closest('[data-testid="message"]')
        return { state: el.dataset.state, done: el.dataset.done ? Number(el.dataset.done) : null, meta: el.innerText, mine: bubble.dataset.mine === 'true', pos: bubble.dataset.pos, caption: (bubble.querySelector('[data-testid="message-text"]') || {}).textContent || '' }
      })()`)
    const waitFile = async (app, name, test, timeout = 30000) => {
      const started = Date.now()
      let last = null
      while (Date.now() - started < timeout) {
        last = await fileOf(app, name)
        if (last !== null && test(last)) return last
        await sleep(150)
      }
      return last
    }
    const fileAction = (app, name, action) =>
      app.eval(`[...document.querySelectorAll('[data-testid="message-file"]')].reverse().find((one) => one.dataset.name === ${JSON.stringify(name)}).querySelector('[data-testid="${action}"]').click()`)
    const seenFiles = (app) => app.command({ cmd: 'files' })

    // Небольшой файл без места на диске (как из буфера обмена): уходит байтами и скачивается сам
    const docText = 'Смета проверки\n'.repeat(4000)
    await a.eval(`(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File([${JSON.stringify(docText)}], 'смета-проверки.txt', { type: 'text/plain' }))
      const input = ${q('picture-input')}
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    const docDraft = await fileDraft(a)
    await a.type('composer-input', 'Смета к пятнице')
    await a.click('composer-send')
    const docOwn = await waitFile(a, 'смета-проверки.txt', (f) => f.state === 'ready')
    const docAtB = await waitFile(b, 'смета-проверки.txt', (f) => f.state === 'ready')
    report.check(
      'файл встал над полем, ушёл с подписью; у Б скачался сам',
      docDraft === 'смета-проверки.txt' && docOwn !== null && docOwn.mine && docAtB !== null && !docAtB.mine && docAtB.caption === 'Смета к пятнице',
      JSON.stringify(docAtB)
    )
    await fileAction(b, 'смета-проверки.txt', 'file-open')
    const openedDoc = await b.waitFor(`true`, 'пауза', 1000).then(async () => {
      for (let i = 0; i < 50; i++) {
        const seen = await seenFiles(b)
        if (seen.opened.length > 0) return seen
        await sleep(150)
      }
      return seenFiles(b)
    })
    const docPath = openedDoc.opened[openedDoc.opened.length - 1] || ''
    const docBytes = docPath && fs.existsSync(docPath) ? fs.readFileSync(docPath) : Buffer.alloc(0)
    report.check(
      '«Открыть» пишет файл в «Загрузки\\Kot» и открывает его; байты те же',
      path.basename(docPath) === 'смета-проверки.txt' && path.basename(path.dirname(docPath)) === 'Kot' && sha256(docBytes) === sha256(Buffer.from(docText)),
      docPath
    )
    await fileAction(b, 'смета-проверки.txt', 'file-save')
    const savedDoc = path.join(openedDoc.downloads, 'saved', 'смета-проверки.txt')
    const saved = await b.waitFor(`true`, 'пауза', 500).then(async () => {
      for (let i = 0; i < 50 && !fs.existsSync(savedDoc); i++) await sleep(150)
      return fs.existsSync(savedDoc) && sha256(fs.readFileSync(savedDoc)) === sha256(Buffer.from(docText))
    })
    report.check('«Сохранить как…» пишет файл туда, куда скажут', saved, savedDoc)
    report.check('в списке чатов у Б — скрепка и подпись', (await previewIs(b, '📎 Смета к пятнице')) === true)

    // Исполняемый файл Kot не запускает: только показывает в папке
    await a.eval(`(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['@echo off'], 'запуск.bat', { type: '' }))
      const input = ${q('picture-input')}
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await fileDraft(a)
    await a.click('composer-send')
    await waitFile(b, 'запуск.bat', (f) => f.state === 'ready')
    const seenBefore = await seenFiles(b)
    await fileAction(b, 'запуск.bat', 'file-open')
    const batNote = await waitFile(b, 'запуск.bat', (f) => /не открывает/.test(f.meta), 10000)
    const seenAfter = await seenFiles(b)
    report.check(
      'исполняемый файл не открывается, а показывается в папке, и окно говорит почему',
      batNote !== null && /не открывает/.test(batNote.meta) && seenAfter.opened.length === seenBefore.opened.length && seenAfter.shown.length === seenBefore.shown.length + 1,
      batNote && batNote.meta
    )

    // Большой файл с диска: выбран скрепкой с настоящим путём, сам у Б не скачивается. Архив: такие Kot открывает
    const bigPath = path.join(DATA, 'selftest-big.zip')
    const bigBytes = crypto.randomBytes(21 * 1024 * 1024)
    fs.writeFileSync(bigPath, bigBytes)
    await a.command({ cmd: 'pick', selector: '[data-testid="picture-input"]', files: [bigPath] })
    const bigDraft = await a.waitFor(`(() => { const el = ${q('file-draft')}; return !!el && el.dataset.pasted === 'false' && el.dataset.name })()`, 'большой файл над полем', 10000).catch(() => '')
    await a.click('composer-send')
    const bigOwn = await waitFile(a, 'selftest-big.zip', (f) => f.state === 'ready', 60000)
    const bigIdle = await waitFile(b, 'selftest-big.zip', (f) => f.state === 'idle', 30000)
    report.check(
      'файл с диска ушёл по ярлыку, без байтов через окно; у Б больше 20 МБ ждёт «Скачать»',
      bigDraft === 'selftest-big.zip' && bigOwn !== null && bigIdle !== null && bigIdle.state === 'idle' && /сам не скачивается/.test(bigIdle.meta),
      JSON.stringify(bigIdle)
    )
    await fileAction(b, 'selftest-big.zip', 'file-fetch')
    const bigReady = await waitFile(b, 'selftest-big.zip', (f) => f.state === 'ready', 60000)
    await fileAction(b, 'selftest-big.zip', 'file-open')
    let bigOpened = ''
    for (let i = 0; i < 100 && bigOpened === ''; i++) {
      const seen = await seenFiles(b)
      bigOpened = seen.opened.find((one) => path.basename(one) === 'selftest-big.zip') || ''
      if (bigOpened === '') await sleep(150)
    }
    report.check(
      'по «Скачать» файл скачался; открытый — байт в байт тот, что выбран у А',
      bigReady !== null && bigReady.state === 'ready' && bigOpened !== '' && sha256(fs.readFileSync(bigOpened)) === sha256(bigBytes),
      bigOpened
    )
    fs.rmSync(bigPath, { force: true })

    // Голосовое с подставного микрофона
    report.check('пока поле пустое, на месте «Отправить» — микрофон', (await a.has('voice-record')) && !(await a.has('composer-send')))
    await a.click('voice-record')
    const recording = await a.waitFor(`(${q('voice-recording')} || { dataset: {} }).dataset.phase === 'recording'`, 'идёт запись', 10000).catch(() => false)
    await sleep(1800)
    const shotRecording = await a.shot('2-a-voice-recording')
    const timer = await a.eval(`(${q('voice-time')} || {}).textContent || ''`)
    await a.click('voice-send')
    const voiceAtB = await b
      .waitFor(
        `(() => { const el = [...document.querySelectorAll('[data-testid="message-voice"]')].pop(); return !!el && el.dataset.state === 'ready' && { duration: Number(el.dataset.duration), bars: [...el.querySelectorAll('[data-testid="voice-wave"] span')].map((bar) => bar.style.height) } })()`,
        'голосовое у Б',
        30000
      )
      .catch(() => null)
    report.check(
      'запись идёт с таймером; голосовое дошло до Б с длиной и полоской громкости',
      recording === true && /^0:0[1-9]$/.test(timer) && voiceAtB !== null && voiceAtB.duration >= 1500 && voiceAtB.duration < 15000 && voiceAtB.bars.length >= 24 && new Set(voiceAtB.bars).size > 1,
      timer + ' ' + JSON.stringify(voiceAtB && { duration: voiceAtB.duration, bars: voiceAtB.bars.length })
    )
    report.check('снимок окна А во время записи не пустой', shotRecording.colors > 8, 'цветов ' + shotRecording.colors)
    await b.eval(`[...document.querySelectorAll('[data-testid="message-voice"]')].pop().querySelector('button').click()`)
    const playing = await b.waitFor(`([...document.querySelectorAll('[data-testid="message-voice"]')].pop() || { dataset: {} }).dataset.playing === 'true'`, 'голосовое играет', 10000).catch(() => false)
    await b.eval(`[...document.querySelectorAll('[data-testid="message-voice"]')].pop().querySelector('[data-testid="voice-speed"]').click()`)
    const speed = await b.eval(`[...document.querySelectorAll('[data-testid="message-voice"]')].pop().querySelector('[data-testid="voice-speed"]').textContent`)
    await b.eval(`[...document.querySelectorAll('[data-testid="message-voice"]')].pop().querySelector('button').click()`)
    report.check('у Б голосовое играет, скорость переключается на 1,5×', playing === true && speed === '1,5×', speed)
    report.check('в списке чатов у Б — микрофон и «Голосовое сообщение»', (await previewIs(b, '🎤 Голосовое сообщение')) === true)

    const voicesBefore = await b.eval(`document.querySelectorAll('[data-testid="message-voice"]').length`)
    await a.click('voice-record')
    await a.waitFor(`(${q('voice-recording')} || { dataset: {} }).dataset.phase === 'recording'`, 'идёт запись', 10000).catch(() => false)
    await sleep(800)
    await a.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const cancelled = await a.waitFor(`!${q('voice-recording')} && !!${q('voice-record')}`, 'запись отменена', 5000).catch(() => false)
    await sleep(1500)
    const voicesAfter = await b.eval(`document.querySelectorAll('[data-testid="message-voice"]').length`)
    report.check('Esc отменяет запись: ничего не ушло', cancelled === true && voicesAfter === voicesBefore, voicesBefore + ' → ' + voicesAfter)
    const shotFiles = await b.shot('2-b-files-feed')
    report.check('снимок окна Б с файлами и голосовым не пустой', shotFiles.colors > 8, 'цветов ' + shotFiles.colors)

    // ---------------------------------------------------------------
    report.step('8б2. Рисование: чистый лист, ластик, заливка, отмена, «Дорисовать» на картинке')
    // Штрих по листу от точки до точки (доли ширины и высоты) событиями указателя, как от мыши
    const stroke = (app, from, to) =>
      app.eval(`(() => {
        const canvas = ${q('draw-canvas')}
        const box = canvas.getBoundingClientRect()
        const at = (fx, fy) => ({ clientX: box.left + box.width * fx, clientY: box.top + box.height * fy })
        const fire = (type, point, buttons) =>
          canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons, ...point }))
        const [x0, y0, x1, y1] = ${JSON.stringify([...from, ...to])}
        fire('pointerdown', at(x0, y0), 1)
        for (let i = 1; i <= 24; i++) fire('pointermove', at(x0 + ((x1 - x0) * i) / 24, y0 + ((y1 - y0) * i) / 24), 1)
        fire('pointerup', at(x1, y1), 0)
        return Number(canvas.dataset.strokes)
      })()`)
    // Точки листа так, как их видит человек
    const sheetAt = (app, points) =>
      app.eval(`(() => {
        const canvas = ${q('draw-canvas')}
        const ctx = canvas.getContext('2d')
        return ${JSON.stringify(points)}.map(([fx, fy]) => [...ctx.getImageData(Math.round(canvas.width * fx), Math.round(canvas.height * fy), 1, 1).data].slice(0, 3).join(','))
      })()`)
    const drawState = (app) =>
      app.eval(`(() => { const c = ${q('draw-canvas')}; return c ? { ...c.dataset, width: c.width, height: c.height } : null })()`)
    // Точки картинки в сообщении с этим текстом
    const picturePoints = (app, text, points) =>
      app.eval(`(() => {
        const el = [...document.querySelectorAll('[data-testid="message"][data-picture="true"]')].reverse().find((m) => m.querySelector('[data-testid="message-text"]').textContent === ${JSON.stringify(text)})
        const img = el && el.querySelector('[data-testid="message-picture"] img')
        if (!img || !img.complete || img.naturalWidth === 0) return null
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        return { size: canvas.width + 'x' + canvas.height, mime: el.querySelector('[data-testid="message-picture"]').dataset.mime, points: ${JSON.stringify(points)}.map(([fx, fy]) => [...ctx.getImageData(Math.round(canvas.width * fx), Math.round(canvas.height * fy), 1, 1).data].slice(0, 3).join(',')) }
      })()`)
    const RED = '229,57,53'
    const BLUE = '30,91,216'
    const WHITE = '255,255,255'
    const INK = '31,31,31'

    await a.click('draw-button')
    await a.waitFor(`!!${q('draw-canvas')}`, 'окно рисования', 10000)
    const sheetOpened = await drawState(a)
    report.check(
      'кисточка у поля ввода открывает чистый белый лист 1280×960, «Готово» пока недоступно',
      sheetOpened !== null && sheetOpened.base === 'sheet' && sheetOpened.width === 1280 && sheetOpened.height === 960 && sheetOpened.sheet === '#ffffff' && (await a.eval(`${q('draw-done')}.disabled`)) === true,
      JSON.stringify(sheetOpened)
    )
    await a.clickSel('[data-testid="draw-color"][data-color="#e53935"]')
    await a.clickSel('[data-testid="draw-size"][data-size="l"]')
    await stroke(a, [0.2, 0.5], [0.8, 0.5])
    await a.click('draw-eraser')
    await stroke(a, [0.6, 0.5], [0.9, 0.5])
    // Число штрихов окно пишет после перерисовки, чуть позже самого штриха
    const strokes = Number(await a.waitFor(`(() => { const n = (${q('draw-canvas')} || { dataset: {} }).dataset.strokes; return n === '2' && n })()`, 'два штриха', 5000).catch(() => 0))
    const [brushed, erased, untouched] = await sheetAt(a, [[0.3, 0.5], [0.7, 0.5], [0.5, 0.2]])
    report.check('кисть рисует выбранным цветом, ластик стирает нарисованное до листа', strokes === 2 && brushed === RED && erased === WHITE && untouched === WHITE, [strokes, brushed, erased, untouched].join(' | '))

    await a.clickSel('[data-testid="draw-color"][data-color="#1e5bd8"]')
    await a.click('draw-fill')
    const [filledCorner, filledErased, keptRed] = await sheetAt(a, [[0.03, 0.03], [0.7, 0.5], [0.3, 0.5]])
    const afterFill = await drawState(a)
    report.check(
      '«Залить» красит лист выбранным цветом, штрихи остаются сверху; выбор цвета включает кисть',
      filledCorner === BLUE && filledErased === BLUE && keptRed === RED && afterFill.sheet === '#1e5bd8' && afterFill.tool === 'brush',
      [filledCorner, filledErased, keptRed, afterFill.sheet, afterFill.tool].join(' | ')
    )
    await a.click('draw-undo')
    const undone = (await sheetAt(a, [[0.03, 0.03]]))[0]
    await a.click('draw-redo')
    const redone = (await sheetAt(a, [[0.03, 0.03]]))[0]
    await a.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'я', code: 'KeyZ', ctrlKey: true, bubbles: true }))`)
    const keyUndone = (await sheetAt(a, [[0.03, 0.03]]))[0]
    await a.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'н', code: 'KeyY', ctrlKey: true, bubbles: true }))`)
    const keyRedone = (await sheetAt(a, [[0.03, 0.03]]))[0]
    report.check(
      '«Отменить» и «Вернуть» — кнопками и Ctrl+Z, Ctrl+Y (и в русской раскладке)',
      undone === WHITE && redone === BLUE && keyUndone === WHITE && keyRedone === BLUE,
      [undone, redone, keyUndone, keyRedone].join(' → ')
    )

    await a.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const drawAsked = await a.waitFor(`!!${q('draw-asking')}`, 'вопрос «Выбросить рисунок?»', 5000).catch(() => false)
    await a.click('draw-keep')
    const drawKept = await drawState(a)
    report.check('Esc не выбрасывает рисунок молча: окно спрашивает, «Рисовать дальше» оставляет всё как было', drawAsked === true && drawKept !== null && drawKept.strokes === '2' && drawKept.sheet === '#1e5bd8', JSON.stringify(drawKept))
    const shotDraw = await a.shot('2-a-draw')
    report.check('снимок окна рисования не пустой', shotDraw.colors > 8, 'цветов ' + shotDraw.colors)

    await a.click('draw-done')
    await a.waitFor(`!${q('draw-canvas')}`, 'окно рисования закрылось', 10000)
    const drawnDraft = await waitDraft(a)
    report.check(
      '«Готово»: рисунок встал над полем ввода как картинка PNG 1280×960',
      drawnDraft !== null && drawnDraft.mime === 'image/png' && drawnDraft.width === 1280 && drawnDraft.height === 960 && drawnDraft.preview === '1280x960',
      JSON.stringify(drawnDraft)
    )
    await a.click('picture-draw')
    await a.waitFor(`!!${q('draw-canvas')}`, 'окно рисования поверх выбранной картинки', 10000)
    const overDraft = await drawState(a)
    const draftFill = await a.has('draw-fill')
    await a.click('draw-cancel')
    const closedEmpty = await a.waitFor(`!${q('draw-canvas')}`, 'окно закрылось без вопроса', 5000).catch(() => false)
    report.check(
      '«Дорисовать» у выбранной картинки открывает её же; «Заливки» на картинке нет; пустое «Отмена» закрывает без вопроса',
      overDraft !== null && overDraft.base === 'picture' && overDraft.width === 1280 && overDraft.height === 960 && !draftFill && closedEmpty === true && (await a.has('picture-draft')),
      JSON.stringify(overDraft)
    )
    await a.type('composer-input', 'Рисунок кота')
    await a.click('composer-send')
    const drawnAtB = await (async () => {
      await waitPicture(b, 'Рисунок кота', shownWhole)
      return picturePoints(b, 'Рисунок кота', [[0.3, 0.5], [0.7, 0.5], [0.03, 0.03]])
    })()
    report.check(
      'у Б рисунок — обычная картинка с подписью и с теми же точками',
      drawnAtB !== null && drawnAtB.size === '1280x960' && drawnAtB.mime === 'image/png' && drawnAtB.points.join('|') === [RED, BLUE, BLUE].join('|'),
      JSON.stringify(drawnAtB)
    )

    // Б дорисовывает картинку, которую прислал А: тёмная полоса вверху, правую половину полосы стирает ластиком
    await b.messageMenu('Вид из окна')
    await b.click('menu-draw')
    await b.waitFor(`!!${q('draw-canvas')}`, 'окно рисования поверх картинки из ленты', 10000)
    const overMessage = await drawState(b)
    await b.clickSel('[data-testid="draw-color"][data-color="#1f1f1f"]')
    await b.clickSel('[data-testid="draw-size"][data-size="l"]')
    await stroke(b, [0.05, 0.1], [0.95, 0.1])
    await b.click('draw-eraser')
    await stroke(b, [0.55, 0.1], [1, 0.1])
    const [inked, unerased, middle] = await sheetAt(b, [[0.2, 0.1], [0.8, 0.1], [0.5, 0.5]])
    report.check(
      '«Дорисовать» в меню картинки: она открывается своим размером; ластик стирает штрих, а картинку не трогает',
      overMessage !== null && overMessage.base === 'picture' && overMessage.width === 800 && overMessage.height === 600 && inked === INK && unerased === '30,136,229' && middle === '255,179,0',
      JSON.stringify(overMessage) + ' ' + [inked, unerased, middle].join(' | ')
    )
    await b.click('draw-done')
    const overDraftB = await waitDraft(b)
    await b.type('composer-input', 'Дорисовала')
    await b.click('composer-send')
    await waitPicture(a, 'Дорисовала', shownWhole)
    const backAtA = await picturePoints(a, 'Дорисовала', [[0.2, 0.1], [0.8, 0.1], [0.5, 0.5]])
    report.check(
      'дорисованная ушла картинкой 800×600: у А тёмная полоса, остальное — прежняя картинка',
      overDraftB !== null && overDraftB.width === 800 && overDraftB.height === 600 && backAtA !== null && backAtA.size === '800x600' && backAtA.points.join('|') === [INK, '30,136,229', '255,179,0'].join('|'),
      JSON.stringify(overDraftB) + ' ' + JSON.stringify(backAtA)
    )

    // ---------------------------------------------------------------
    report.step('8б3. QR-код: свой адрес, чтение файлом, вставкой из буфера и камерой')
    await a.openMenu()
    await a.click('my-address-qr')
    await a.waitFor(`!!${q('qr-code')}`, 'QR-код адреса')
    await a.shot('2-a-qr-address')
    await a.click('qr-show-done')
    const addressQr = await a.qrImage('my-address-qr')
    await a.closeMenu()
    report.check('у «Моего адреса» в меню кнопка «QR-код»: в коде адрес, 29 клеток', addressQr.text === profileA.address && addressQr.modules === 29, addressQr.modules + ' клеток')
    // Какие камеры включало окно Б: все должны погаснуть, как только код прочитан или окно закрыли
    await b.eval(`(() => {
      window.qrSaved = navigator.mediaDevices.getUserMedia
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      window.qrCams = []
      navigator.mediaDevices.getUserMedia = async (want) => {
        const stream = await real(want)
        if (want.video) window.qrCams.push(stream)
        return stream
      }
    })()`)
    const camsOff = `window.qrCams.length > 0 && window.qrCams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'))`
    await b.menu('new-chat-button')
    const byFile = await b.scanImage('new-chat-scan', addressQr.png)
    const fileRead = await b.eval(`${q('new-chat-address')}.value`)
    const fileCamOff = await b.waitFor(camsOff, 'камера погасла', 5000).catch(() => false)
    report.check('«Сканировать QR» включает камеру; файл с кодом ставит адрес в поле, окно закрывается, камера гаснет', byFile && fileRead === profileA.address && fileCamOff === true, fileRead.slice(0, 12))
    await b.type('new-chat-address', '')
    const noCodePng = await b.eval(`(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 200
      canvas.height = 200
      const g = canvas.getContext('2d')
      g.fillStyle = '#e53935'
      g.fillRect(0, 0, 200, 200)
      return canvas.toDataURL('image/png')
    })()`)
    const noCodeClosed = await b.scanImage('new-chat-scan', noCodePng)
    const noCode = await b.waitFor(`(${q('qr-error')} || {}).textContent`, 'ответ «кода нет»', 10000).catch(() => '')
    await b.shot('2-b-qr-scan')
    await a.openMenu()
    await a.shot('2-a-menu-qr')
    await a.closeMenu()
    report.check('картинка без кода: окно остаётся открытым и объясняет, что кода не нашлось', !noCodeClosed && /не нашлось QR-кода/.test(noCode), noCode)
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const scanEscaped = await b.waitFor(`!${q('qr-scan')}`, 'окно сканирования закрыто', 5000).catch(() => false)
    const escCamOff = await b.waitFor(camsOff, 'камера погасла', 5000).catch(() => false)
    report.check('Esc закрывает только окно сканирования, «Новый чат» остаётся; камера гаснет', scanEscaped === true && (await b.has('new-chat-address')) && escCamOff === true)
    const byPaste = await b.scanImage('new-chat-scan', addressQr.png, 'paste')
    const pasteRead = await b.eval(`${q('new-chat-address')}.value`)
    report.check('снимок экрана с кодом из буфера (Ctrl+V) тоже читается', byPaste && pasteRead === profileA.address, pasteRead.slice(0, 12))
    await b.click('dialog-close')
    await b.waitFor(`!${q('dialog')}`, '«Новый чат» закрыт')
    // Камера, перед которой держат QR-код: подставная, рисует код адреса на сером фоне
    await b.eval(`(async () => {
      const img = new Image()
      img.src = ${JSON.stringify(addressQr.png)}
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 480
      const g = canvas.getContext('2d')
      const draw = () => {
        g.fillStyle = '#808080'
        g.fillRect(0, 0, 640, 480)
        g.drawImage(img, 180, 100, 280, 280)
      }
      draw()
      window.qrDraw = setInterval(draw, 100)
      window.qrCams = []
      navigator.mediaDevices.getUserMedia = async (want) => {
        const stream = canvas.captureStream(10)
        window.qrCams.push(stream)
        return stream
      }
    })()`)
    await b.menu('join-button')
    await b.click('join-scan')
    const byCamera = await b.waitFor(`(() => { const v = (${q('join-invite')} || {}).value; return !${q('qr-scan')} && v })()`, 'код с камеры', 20000).catch(() => '')
    const cameraOff = await b.waitFor(camsOff, 'камера погасла', 5000).catch(() => false)
    report.check('камерой: код в кадре читается сам, строка встаёт в поле, окно закрывается, камера гаснет', byCamera === profileA.address && cameraOff === true, String(byCamera).slice(0, 12))
    await b.click('dialog-close')
    await b.waitFor(`!${q('dialog')}`, '«Войти по приглашению» закрыто')
    await b.eval(`(() => {
      clearInterval(window.qrDraw)
      navigator.mediaDevices.getUserMedia = window.qrSaved
    })()`)

    await stop(a)
    await stop(b)
    b = launch('b')
    await b.ready
    await b.click('chat-item')
    const keptPicture = await waitPicture(b, 'Вид из окна', shownWhole)
    const alone = await b.menuText('peers')
    report.check(
      'после перезапуска Б один, без сети: полученные картинки открываются с диска',
      keptPicture !== null && shownWhole(keptPicture) && keptPicture.center === '255,179,0' && alone === 'никого на связи',
      alone
    )
    await stop(b)

    // ---------------------------------------------------------------
    report.step('8в. Имена: своё имя, подпись собеседника, поиск по чатам')
    const short = (address) => address.slice(0, 6) + '…' + address.slice(-4)
    const chatOf = async (app, address) => (await app.chats()).find((c) => c.peer === address) || null
    const waitChat = async (app, address, test, timeout = 30000) => {
      const started = Date.now()
      let last = null
      while (Date.now() - started < timeout) {
        last = await chatOf(app, address)
        if (last !== null && test(last)) return last
        await sleep(150)
      }
      return last
    }
    const headTitle = (app) => app.eval(`(${q('chat-title')} || {}).textContent || ''`)
    const dialogClosed = (app) => app.waitFor(`!${q('dialog')}`, 'окно закрыто', 10000).catch(() => false)

    a = launch('a')
    b = launch('b')
    await a.ready
    await b.ready
    await a.click('chat-item')
    await b.click('chat-item')
    await a.waitMessage('гифка')
    await b.waitMessage('гифка')

    const plain = await chatOf(b, profileA.address)
    report.check(
      'пока имён нет, чат назван коротким адресом, в кружке два его первых знака',
      plain !== null && plain.title === short(profileA.address) && plain.letters === profileA.address.slice(0, 2).toUpperCase(),
      plain ? plain.title + ', в кружке «' + plain.letters + '»' : ''
    )
    report.check('в меню А написано, что имя не задано', (await a.menuText('my-name')) === 'Имя не задано')

    await a.menu('my-name-button')
    await a.type('my-name-input', 'x'.repeat(65))
    await a.click('my-name-submit')
    const tooLong = await a.text('dialog-error').catch(() => '')
    report.check('имя длиннее 64 знаков окно не берёт и объясняет почему', /длиннее 64/.test(tooLong), tooLong)
    await a.shot('2-a-name-dialog')
    await a.type('my-name-input', '  Алиса   Кузнецова ')
    await a.saveName()
    const ownName = await a.menuText('my-name')
    report.check('А назвал себя: имя стоит в меню, лишние пробелы убраны', ownName === 'Алиса Кузнецова', ownName)

    const namedAtB = await waitChat(b, profileA.address, (c) => c.title === 'Алиса Кузнецова')
    report.check(
      'у Б чат назван именем А, в кружке первые буквы имени',
      namedAtB !== null && namedAtB.title === 'Алиса Кузнецова' && namedAtB.letters === 'АК',
      namedAtB ? namedAtB.title + ', в кружке «' + namedAtB.letters + '»' : ''
    )
    report.check('в шапке открытого чата у Б то же имя', (await headTitle(b)) === 'Алиса Кузнецова', await headTitle(b))

    // Подпись: её даёт Б, и видит её только Б
    await b.click('chat-info')
    const ownShown = await b.text('contact-own-name')
    const contactAddress = await b.text('contact-address')
    report.check(
      'сведения о собеседнике: как он называет себя и его полный адрес',
      /Алиса Кузнецова/.test(ownShown) && contactAddress === profileA.address,
      ownShown
    )
    await b.type('contact-name-input', 'Саша')
    const shotContact = await b.shot('2-b-contact')
    report.check('снимок сведений о собеседнике не пустой', shotContact.colors > 8, 'цветов ' + shotContact.colors)
    await b.click('contact-name-submit')
    await dialogClosed(b)
    const labeled = await waitChat(b, profileA.address, (c) => c.title === 'Саша')
    report.check(
      'Б подписал собеседника по-своему: в списке и в шапке стоит подпись',
      labeled !== null && labeled.title === 'Саша' && labeled.letters === 'С' && (await headTitle(b)) === 'Саша',
      labeled ? labeled.title : ''
    )
    await b.menu('my-name-button')
    await b.type('my-name-input', 'Борис')
    await b.saveName()
    const namedAtA = await waitChat(a, profileB.address, (c) => c.title === 'Борис')
    report.check(
      'Б назвал себя, А это видит; о подписи «Саша» А не знает, своё имя у него прежнее',
      namedAtA !== null && namedAtA.title === 'Борис' && (await a.menuText('my-name')) === 'Алиса Кузнецова',
      namedAtA ? namedAtA.title : ''
    )

    // Второй чат, сразу с подписью: без него искать не в чем
    const unknown = encodeAddress(crypto.randomBytes(32))
    await b.menu('new-chat-button')
    await b.type('new-chat-address', unknown)
    await b.type('new-chat-name', 'Вера')
    await b.click('new-chat-submit')
    await b.text('invite-text')
    await b.click('dialog-close')
    const vera = await waitChat(b, unknown, (c) => c.title === 'Вера')
    report.check('новый чат создан сразу с подписью', vera !== null && vera.title === 'Вера' && (await b.chats()).length === 2)
    const shotNames = await b.shot('2-b-names')
    report.check('снимок окна Б с именами не пустой', shotNames.colors > 8, 'цветов ' + shotNames.colors)

    const found = async (text) => {
      await b.type('chat-search', text)
      await sleep(250)
      return (await b.chats()).map((c) => c.title)
    }
    const byLabel = await found('вер')
    const byCase = await found('САША')
    const byOwnName = await found('кузнец')
    const byAddress = await found(profileA.address.slice(8, 20))
    report.check(
      'поиск отбирает чаты по подписи, по имени, которым назвался собеседник, и по адресу; регистр не важен',
      byLabel.join() === 'Вера' && byCase.join() === 'Саша' && byOwnName.join() === 'Саша' && byAddress.join() === 'Саша',
      [byLabel, byCase, byOwnName, byAddress].map((list) => list.join('+') || 'пусто').join(' / ')
    )
    const nothing = await found('такого нет')
    report.check('если ничего не нашлось, окно так и пишет', nothing.length === 0 && (await b.has('chat-search-empty')))
    await b.click('chat-search-clear')
    await sleep(250)
    report.check('крестик очищает поиск: оба чата на месте', (await b.chats()).length === 2 && (await b.eval(`${q('chat-search')}.value`)) === '')

    // Двое названы одинаково: окно дописывает к имени адрес
    await b.clickSel(chatItem(unknown))
    await b.waitFor(`(${q('chat')} || { dataset: {} }).dataset.chatId === (${sel(chatItem(unknown))} || { dataset: {} }).dataset.chatId`, 'открыт второй чат')
    await b.click('chat-info')
    await b.type('contact-name-input', 'Саша')
    await b.click('contact-name-submit')
    await dialogClosed(b)
    const twinB = await waitChat(b, unknown, (c) => c.twin)
    const twinA = await chatOf(b, profileA.address)
    report.check(
      'два чата с одним именем различаются адресом, дописанным к имени',
      twinB !== null && twinB.twin && twinA !== null && twinA.twin && twinB.shownTitle.includes(short(unknown)) && twinA.shownTitle.includes(short(profileA.address)),
      twinB ? twinB.shownTitle + ' / ' + (twinA ? twinA.shownTitle : '') : ''
    )
    await b.click('chat-info')
    await b.type('contact-name-input', 'Вера')
    await b.click('contact-name-submit')
    await dialogClosed(b)
    await waitChat(b, unknown, (c) => c.title === 'Вера')

    // Пустая подпись возвращает имя, которым человек назвался сам
    await b.clickSel(chatItem(profileA.address))
    await b.waitFor(`(${q('chat')} || { dataset: {} }).dataset.chatId === (${sel(chatItem(profileA.address))} || { dataset: {} }).dataset.chatId`, 'открыт первый чат')
    await b.click('chat-info')
    await b.type('contact-name-input', '')
    await b.click('contact-name-submit')
    await dialogClosed(b)
    const unlabeled = await waitChat(b, profileA.address, (c) => c.title === 'Алиса Кузнецова')
    report.check('пустая подпись снимает прежнюю: чат снова назван именем, которым назвался А', unlabeled !== null && unlabeled.title === 'Алиса Кузнецова')

    await stop(a)
    await stop(b)
    b = launch('b')
    await b.ready
    await b.waitFor(`(${q('chat-list')} || { dataset: {} }).dataset.count === '2'`, 'список чатов после перезапуска')
    const keptNames = (await b.chats()).map((c) => c.title).sort().join()
    const keptOwn = await b.menuText('my-name')
    report.check(
      'после перезапуска Б один, без сети: имя собеседника, подпись и своё имя на месте',
      keptNames === 'Алиса Кузнецова,Вера' && keptOwn === 'Борис',
      keptNames + ' / ' + keptOwn
    )

    // ---------------------------------------------------------------
    report.step('8г. Непрочитанные: кружок с числом у чата')
    a = launch('a')
    await a.ready
    await a.click('chat-item')
    await a.waitMessage('гифка')
    // У Б открыт другой чат
    await b.clickSel(chatItem(unknown))
    // Второе сообщение набирают, пока первое ещё уходит: набранное не должно пропасть.
    // Нажатие и набор идут одной командой, чтобы набор точно пришёлся на время отправки
    await a.type('composer-input', 'непрочитанное раз')
    await a.waitFor(`(() => { const el = ${q('composer-send')}; return !!el && !el.disabled })()`, 'кнопка отправки')
    await a.eval(`(() => {
      ${q('composer-send')}.click()
      setTimeout(() => {
        const el = ${q('composer-input')}
        el.focus()
        const range = document.createRange()
        range.selectNodeContents(el)
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        document.execCommand('insertText', false, 'непрочитанное два')
      }, 0)
      return true
    })()`)
    await a.waitMessage('непрочитанное раз')
    await sleep(400)
    const keptTyped = await a.eval(`${q('composer-input')}.dataset.value`)
    report.check('текст, набранный, пока уходит предыдущее сообщение, остался в поле', keptTyped === 'непрочитанное два', '«' + keptTyped + '»')
    await a.click('composer-send')
    // Отправка не удалась: поле очищено заранее, поэтому набранное должно в него вернуться
    await a.waitMessage('непрочитанное два')
    await a.type('composer-input', 'д'.repeat(16385))
    await a.click('composer-send')
    const refusedLong = await a
      .waitFor(`/длиннее/.test((${q('chat-error')} || {}).textContent || '') && ${q('chat-error')}.textContent`, 'отказ длинному сообщению', 10000)
      .catch(() => '')
    const keptLong = await a.eval(`${q('composer-input')}.dataset.value.length`)
    report.check(
      'слишком длинное сообщение не уходит, окно объясняет почему, набранное остаётся в поле',
      /длиннее 16384/.test(refusedLong) && keptLong === 16385,
      refusedLong + '; в поле ' + keptLong + ' знаков'
    )
    await a.type('composer-input', '')
    const two = await waitChat(b, profileA.address, (c) => c.unread === 2, 40000)
    report.check(
      'чат не открыт: у него кружок с числом новых сообщений',
      two !== null && two.unread === 2 && two.badge === '2',
      two ? 'число ' + two.unread + ', в кружке ' + two.badge : ''
    )
    const quietB = await chatOf(b, unknown)
    const quietA = await chatOf(a, profileB.address)
    report.check('у чата без новых сообщений и у автора кружка нет', quietB !== null && quietB.badge === null && quietA !== null && quietA.badge === null)
    const shotUnread = await b.shot('2-b-unread')
    report.check('снимок окна Б с непрочитанными не пустой', shotUnread.colors > 8, 'цветов ' + shotUnread.colors)

    await b.clickSel(chatItem(profileA.address))
    await b.waitMessage('непрочитанное два')
    const opened = await waitChat(b, profileA.address, (c) => c.unread === 0, 10000)
    report.check('Б открыл чат: кружок пропал', opened !== null && opened.unread === 0 && opened.badge === null)
    const readByB = await a.waitMessageBy('непрочитанное два', (m) => m !== null && m.read === 1, 20000)
    report.check('у А галочки стали «прочитано», в подсказке — когда', readByB !== null && readByB.read === 1 && /^Прочитано: сегодня, \d/.test(readByB.ticks || ''), readByB && readByB.ticks)
    const tickColors = await a.eval(`(() => {
      const el = [...document.querySelectorAll('[data-testid="message"][data-read]')].pop().querySelector('[data-testid="message-ticks"]')
      return [getComputedStyle(el).color, getComputedStyle(el.parentElement).color]
    })()`)
    report.check('и другого цвета, чем время рядом', tickColors[0] !== tickColors[1], tickColors.join(' / '))

    // В окно не смотрят: чат открыт, но сообщения человек не видел
    await b.focus(false)
    await a.send('пока Б отвернулся')
    await b.waitMessage('пока Б отвернулся')
    const away = await waitChat(b, profileA.address, (c) => c.unread === 1, 10000)
    report.check('окно не выбрано: новое сообщение в открытом чате остаётся непрочитанным', away !== null && away.unread === 1 && away.badge === '1')
    const notYet = await a.waitMessageBy('пока Б отвернулся', (m) => m !== null && m.fixed, 20000)
    report.check('и у А оно не «прочитано»: дошло, но его не видели', notYet !== null && notYet.fixed && notYet.read === null && /^Сообщение уже на большинстве/.test(notYet.ticks || ''), notYet && notYet.ticks)
    // Окно выбрано, но его не видно: свёрнуто или целиком закрыто другим окном
    await b.focus(true, false)
    await sleep(600)
    const covered = await chatOf(b, profileA.address)
    report.check('окно выбрано, но его не видно: сообщение по-прежнему непрочитанное', covered !== null && covered.unread === 1)
    await b.focus(true)
    const returned = await waitChat(b, profileA.address, (c) => c.unread === 0, 10000)
    report.check('Б вернулся в окно: сообщение прочитано', returned !== null && returned.unread === 0)
    const readLater = await a.waitMessageBy('пока Б отвернулся', (m) => m !== null && m.read === 1, 20000)
    report.check('и А это видит', readLater !== null && readLater.read === 1)
    await a.shot('2-a-read')

    await b.focus(false)
    await a.send('перед перезапуском')
    await b.waitMessage('перед перезапуском')
    await waitChat(b, profileA.address, (c) => c.unread === 1, 10000)
    await stop(b)
    b = launch('b')
    await b.ready
    const keptUnread = await waitChat(b, profileA.address, (c) => c.unread === 1, 15000)
    report.check('после перезапуска счётчик тот же: чат ещё не открывали', keptUnread !== null && keptUnread.unread === 1 && keptUnread.badge === '1')
    await b.clickSel(chatItem(profileA.address))
    const cleared8 = await waitChat(b, profileA.address, (c) => c.unread === 0, 10000)
    report.check('открыли чат в рабочем окне: прочитано', cleared8 !== null && cleared8.unread === 0)

    // ---------------------------------------------------------------
    report.step('8г1. Ответы, правка, удаление и реакции')
    {
      await a.clickSel(chatItem(profileB.address))
      await b.clickSel(chatItem(profileA.address))
      await b.focus(true)
      await b.send('Вопрос от Б')
      await a.waitMessage('Вопрос от Б')
      const menuHas = (app) =>
        app.eval(`({
        cats: document.querySelectorAll('[data-testid="menu-reaction"]').length,
        reply: !!${q('menu-reply')}, edit: !!${q('menu-edit')}, copy: !!${q('menu-copy')}, remove: !!${q('menu-remove')}
      })`)
      const closeMessageMenu = async (app) => {
        await app.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
        await app.waitFor(`!${q('message-menu')}`, 'меню закрыто')
      }
      await a.messageMenu('Вопрос от Б')
      const othersMenu = await menuHas(a)
      await a.shot('2-a-message-menu')
      report.check('меню не закрывается само', await a.has('message-menu'))
      report.check(
        'меню чужого сообщения: шесть котов, «Ответить», «Копировать», «Удалить», а «Изменить» нет',
        othersMenu.cats === 6 && othersMenu.reply && othersMenu.copy && othersMenu.remove && !othersMenu.edit,
        JSON.stringify(othersMenu)
      )
      await closeMessageMenu(a)
      report.check('Esc закрывает меню', !(await a.has('message-menu')))
      await a.messageMenu('Вопрос от Б')
      await a.clickSel('[data-testid="menu-reaction"][data-cat="like"]')
      const likedA = await a.waitMessageBy('Вопрос от Б', (m) => m !== null && m.reactions === 'like:1*')
      const likedB = await b.waitMessageBy('Вопрос от Б', (m) => m !== null && m.reactions === 'like:1')
      report.check('реакция из меню видна у обоих, своя отмечена', likedA.reactions === 'like:1*' && likedB.reactions === 'like:1', likedA.reactions + ' / ' + likedB.reactions)
      await b.clickSel('[data-testid="message"] [data-testid="reaction"][data-cat="like"]')
      const bothA = await a.waitMessageBy('Вопрос от Б', (m) => m !== null && m.reactions === 'like:2*')
      report.check('нажатие на чужую реакцию ставит такую же: их две', bothA.reactions === 'like:2*', bothA.reactions)
      await a.messageMenu('Вопрос от Б')
      await a.clickSel('[data-testid="menu-reaction"][data-cat="love"]')
      const severalB = await b.waitMessageBy('Вопрос от Б', (m) => m !== null && m.reactions === 'like:2* love:1')
      report.check('другая реакция из меню добавляется к своей прежней: у человека их несколько', severalB.reactions === 'like:2* love:1', severalB.reactions)
      await a.messageMenu('Вопрос от Б')
      const marked = await a.eval(`[...document.querySelectorAll('[data-testid="menu-reaction"][data-mine="yes"]')].map((el) => el.dataset.cat).join()`)
      report.check('в меню отмечены обе свои реакции', marked === 'like,love', marked)
      await closeMessageMenu(a)
      await a.clickSel('[data-testid="message"] [data-testid="reaction"][data-cat="love"]')
      const droppedB = await b.waitMessageBy('Вопрос от Б', (m) => m !== null && m.reactions === 'like:2*')
      report.check('нажатие на свою реакцию снимает только её', droppedB.reactions === 'like:2*', droppedB.reactions)
      await a.clickSel('[data-testid="message"] [data-testid="reaction"][data-cat="like"]')
      const leftB = await b.waitMessageBy('Вопрос от Б', (m) => m !== null && m.reactions === 'like:1*')
      report.check('и вторую так же', leftB.reactions === 'like:1*', leftB.reactions)

      // Ответ
      await a.messageMenu('Вопрос от Б')
      await a.click('menu-reply')
      const replyBar = await a.waitFor(`(${q('compose-target')} || { dataset: {} }).dataset.kind`, 'полоска ответа')
      await a.shot('2-a-reply-bar')
      await a.send('Ответ А')
      const replyA = await a.waitMessageBy('Ответ А', (m) => m !== null && m.quote !== null)
      const replyB = await b.waitMessageBy('Ответ А', (m) => m !== null && m.quote !== null)
      report.check(
        'ответ уходит с цитатой: у обоих над текстом автор и начало сообщения',
        replyBar === 'reply' && /Вопрос от Б/.test(replyA.quote || '') && /Вопрос от Б/.test(replyB.quote || '') && /Вы/.test(replyB.quote || ''),
        (replyA.quote || '') + ' / ' + (replyB.quote || '')
      )
      report.check('после отправки полоски ответа нет', !(await a.has('compose-target')))
      // Правка: набранное до неё возвращается в поле
      await a.type('composer-input', 'черновик')
      await a.messageMenu('Ответ А')
      const ownMenu = await menuHas(a)
      report.check('в меню своего сообщения есть «Изменить»', ownMenu.edit)
      await a.click('menu-edit')
      const editField = await a.eval(`${q('composer-input')}.dataset.value`)
      const editBar = await a.eval(`(${q('compose-target')} || { dataset: {} }).dataset.kind`)
      report.check('«Изменить» ставит текст сообщения в поле', editField === 'Ответ А' && editBar === 'edit', editField + ' / ' + editBar)
      await a.shot('2-a-edit-bar')
      await a.send('Ответ А, поправлено')
      const editedB = await b.waitMessageBy('Ответ А, поправлено', (m) => m !== null && m.edited)
      const editedA = await a.waitMessageBy('Ответ А, поправлено', (m) => m !== null && m.edited)
      report.check(
        'исправленное видят оба, с пометкой «изменено» и прежней цитатой',
        editedB !== null && editedB.edited && editedA !== null && editedA.edited && /Вопрос от Б/.test(editedB.quote || '') && (await b.waitMessage('Ответ А', {}, 1000)) === null
      )
      const restored = await a.waitFor(`${q('composer-input')}.dataset.value`, 'поле после правки')
      report.check('после правки в поле вернулось набранное до неё', restored === 'черновик', restored)
      const previewOf = `(document.querySelector('${chatItem(profileA.address)} [data-testid="chat-preview"]') || {}).textContent`
      await b.waitFor(`/поправлено/.test(${previewOf})`, 'исправленное в списке чатов', 10000).catch(() => false)
      const previewB = await b.eval(previewOf)
      report.check('в списке чатов под названием — исправленный текст', /поправлено/.test(previewB), previewB)

      // Стрелка вверх в пустом поле — правка своего последнего; Esc — отмена
      await a.type('composer-input', '')
      await a.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`)
      await sleep(200)
      const upField = await a.eval(`${q('composer-input')}.dataset.value`)
      await a.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
      await sleep(200)
      report.check(
        'стрелка вверх в пустом поле берёт на правку своё последнее сообщение, Esc отменяет',
        upField === 'Ответ А, поправлено' && !(await a.has('compose-target')) && (await a.eval(`${q('composer-input')}.dataset.value`)) === '',
        upField
      )

      for (let i = 0; i < 4; i++) await b.send('Отвлечённое ' + (i + 1))
      await a.waitMessage('Отвлечённое 4')
      await b.clickSel(`[data-testid="message"][data-reply] [data-testid="message-quote"]`)
      const flashed = await b.waitMessageBy('Вопрос от Б', (m) => m !== null && m.flash, 10000)
      report.check('нажатие на цитату показывает сообщение и подсвечивает его', flashed !== null && flashed.flash)
      await a.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))`)
      await sleep(200)
      const upLater = await a.eval(`${q('composer-input')}.dataset.value`)
      await a.eval(`${q('composer-input')}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
      await sleep(200)
      report.check('после чужих сообщений стрелка вверх берёт всё равно своё последнее', upLater === 'Ответ А, поправлено' && (await a.eval(`${q('composer-input')}.dataset.value`)) === '', upLater)

      // Реакции не считаются новыми сообщениями
      await b.focus(false)
      await a.messageMenu('Отвлечённое 4')
      await a.clickSel('[data-testid="menu-reaction"][data-cat="laugh"]')
      await b.waitMessageBy('Отвлечённое 4', (m) => m !== null && m.reactions === 'laugh:1')
      await sleep(600)
      const calm = await chatOf(b, profileA.address)
      report.check('реакция не делает чат непрочитанным', calm !== null && calm.unread === 0, calm ? 'непрочитанных ' + calm.unread : '')
      await b.focus(true)

      // Удаление
      await a.send('Убрать у собеседника')
      await a.send('Убрать у всех')
      await b.waitMessage('Убрать у всех')
      await a.messageMenu('Убрать у собеседника')
      await a.click('menu-remove')
      await a.waitFor(`!!${q('remove-menu')}`, 'окно «Удалить сообщение?»')
      const ownChoices = await a.eval(`({ rows: [...${q('remove-menu')}.querySelectorAll('button')].map((el) => el.dataset.testid + '=' + el.textContent).join('; '), what: ${q('remove-quote')}.textContent, menu: !!${q('message-menu')}, height: Math.round(${q('dialog')}.getBoundingClientRect().height) })`)
      await a.shot('2-a-remove')
      report.check(
        '«Удалить…» открывает небольшое окно: что удаляют и у кого, сначала у себя, у всех — последним',
        ownChoices.rows === 'remove-me=Удалить у себяТолько на этом устройстве; remove-others=Удалить у собеседникаУ вас останется с пометкой; remove-all=Удалить у всехИ у вас, и у собеседника' && ownChoices.what === 'Убрать у собеседника' && !ownChoices.menu && ownChoices.height < 340,
        JSON.stringify(ownChoices)
      )
      report.check('фокус в нём стоит на «Отмена»', (await a.focused()) === 'dialog: remove-cancel', await a.focused())
      await a.click('remove-others')
      const keptA = await a.waitMessageBy('Убрать у собеседника', (m) => m !== null && m.removed !== null)
      const goneB = await b.waitFor(`![...document.querySelectorAll('[data-testid="message-text"]')].some((el) => el.textContent === 'Убрать у собеседника')`, 'пропало у Б', 30000).catch(() => false)
      report.check('«у собеседника»: у Б пропало, у А осталось с пометкой', goneB === true && keptA !== null && keptA.removed === 'Убрано у собеседника', keptA ? keptA.removed : '')
      await a.messageMenu('Убрать у всех')
      await a.click('menu-remove')
      await a.click('remove-all')
      const goneAllB = await b.waitFor(`![...document.querySelectorAll('[data-testid="message-text"]')].some((el) => el.textContent === 'Убрать у всех')`, 'пропало у Б', 30000).catch(() => false)
      const goneAllA = await a.waitFor(`![...document.querySelectorAll('[data-testid="message-text"]')].some((el) => el.textContent === 'Убрать у всех')`, 'пропало у А', 10000).catch(() => false)
      report.check('«у всех»: пропало у обоих', goneAllA === true && goneAllB === true)

      // С клавиатуры: по меню ходят стрелки, Tab остаётся в окне, Esc закрывает только верхнее, фокус возвращается в поле ввода
      await a.eval(`${q('composer-input')}.focus()`)
      await a.key('Shift')
      await a.messageMenu('Убрать у собеседника')
      const walked = [await a.focused(), await a.key('ArrowRight'), await a.key('ArrowDown'), await a.key('End'), await a.key('ArrowDown'), await a.key('ArrowUp')]
      report.check(
        'меню, открытое с клавиатуры: первый пункт выделен сразу, → по реакциям, ↓ и ↑ по пунктам по кругу, End — к последнему',
        walked.join('; ') === ['reaction', 'reaction', 'reply', 'remove', 'reaction', 'remove'].map((name) => 'message-menu: menu-' + name).join('; '),
        walked.join('; ')
      )
      await a.eval(`document.activeElement.click()`)
      await a.waitFor(`!!${q('remove-menu')}`, 'окно «Удалить сообщение?»')
      const tabbed = [await a.focused(), await a.key('Tab'), await a.key('Tab'), await a.key('Tab', { shift: true }), await a.key('Escape')]
      report.check(
        'окно удаления: Tab ходит по нему по кругу и не уходит под него, Esc закрывает, курсор снова в поле ввода',
        tabbed.join('; ') === 'dialog: remove-cancel; dialog: dialog-close; dialog: remove-me; dialog: dialog-close; composer-input' && !(await a.has('dialog')),
        tabbed.join('; ')
      )
      await b.messageMenu('Ответ А, поправлено')
      await b.click('menu-remove')
      await b.waitFor(`!!${q('remove-menu')}`, 'окно «Удалить сообщение?»')
      const othersChoices = await b.eval(`({ all: !!${q('remove-all')}, others: !!${q('remove-others')}, me: !!${q('remove-me')} })`)
      report.check('чужое сообщение можно удалить только у себя', !othersChoices.all && !othersChoices.others && othersChoices.me, JSON.stringify(othersChoices))
      await b.click('remove-me')
      const goneMeB = await b.waitFor(`![...document.querySelectorAll('[data-testid="message-text"]')].some((el) => el.textContent === 'Ответ А, поправлено')`, 'пропало у Б', 10000).catch(() => false)
      await sleep(1500)
      report.check('«у себя»: пропало только у Б, у А на месте', goneMeB === true && (await a.waitMessage('Ответ А, поправлено', {}, 1000)) !== null)
      await a.shot('2-a-notes')
      const shotNotes = await b.shot('2-b-notes')
      report.check('снимок окна Б с реакциями и ответами не пустой', shotNotes.colors > 8, 'цветов ' + shotNotes.colors)
    }

    // ---------------------------------------------------------------
    report.step('8г2. Поиск по переписке')
    {
      await a.clickSel(chatItem(profileB.address))
      await b.clickSel(chatItem(profileA.address))
      const pairOnB = await b.eval(`${q('chat')}.dataset.chatId`)
      const pairOnA = await a.eval(`${q('chat')}.dataset.chatId`)
      await b.send('Манул ждёт у ёлки')
      await a.waitMessage('Манул ждёт у ёлки')
      // Сотня сообщений после искомого: чтобы перейти к нему, ленту придётся подгрузить
      await a.eval(`(async () => { for (let i = 1; i <= 110; i++) await window.bridge.request('msg.send', { id: '${pairOnA}', text: 'Заполнение ' + i, reply: null }) })()`)
      await b.waitMessage('Заполнение 110', {}, 60000)
      // Б уходит в другой чат: найденное откроет нужный
      await b.clickSel(chatItem(unknown))
      await b.waitFor(`(${q('chat')} || { dataset: {} }).dataset.chatId !== '${pairOnB}'`, 'открыт другой чат')

      const rows = (app) =>
        app.eval(`[...document.querySelectorAll('[data-testid="found-message"]')].map((el) => ({
          chat: el.dataset.chatId,
          pos: Number(el.dataset.pos),
          text: el.querySelector('[data-testid="found-snippet"]').textContent,
          author: (el.querySelector('[data-testid="found-author"]') || {}).textContent || null,
          marks: [...el.querySelectorAll('[data-testid="found-mark"]')].map((m) => m.textContent),
          active: el.dataset.active === 'true'
        }))`)
      const search = async (app, text) => {
        await app.type('chat-search', text)
        await app.waitFor(`(${q('chat-list')} || { dataset: {} }).dataset.foundFor === ${JSON.stringify(text)} || ${JSON.stringify(text.replace(/\s/g, ''))}.length < 2`, 'поиск', 10000).catch(() => {})
        await sleep(300)
        return rows(app)
      }
      const fir = await search(b, 'елки')
      report.check(
        'поиск по «елки» находит «ёлки» в переписке: своё подписано «Вы», найденное выделено',
        fir.length === 1 && fir[0].chat === pairOnB && fir[0].text === 'Манул ждёт у ёлки' && fir[0].author === 'Вы: ' && fir[0].marks.join() === 'ёлки',
        JSON.stringify(fir)
      )
      report.check(
        'над найденным заголовок «Сообщения», чатов с таким названием нет и «Ничего не найдено» не пишется',
        (await b.text('found-messages-heading')) === 'Сообщения' && !(await b.has('found-chats-heading')) && !(await b.has('chat-search-empty')) && (await b.chats()).length === 0
      )
      await b.shot('2-b-search')
      const single = await search(b, 'м')
      report.check('по одной букве сообщения не ищутся', single.length === 0 && (await b.eval(`${q('chat-list')}.dataset.found`)) === 'none')

      const manul = await search(b, 'МАНУЛ')
      await b.clickSel(`[data-testid="found-message"][data-pos="${manul[0].pos}"]`)
      await b.waitFor(`(${q('chat')} || { dataset: {} }).dataset.chatId === '${pairOnB}'`, 'открылся чат с найденным')
      const flashed = await b.waitMessageBy('Манул ждёт у ёлки', (m) => m !== null && m.flash, 15000)
      const inView = await b.eval(`(() => {
        const el = document.querySelector('[data-testid="message"][data-pos="${manul[0].pos}"]')
        const box = ${q('feed')}
        if (!el || !box) return false
        const r = el.getBoundingClientRect()
        const f = box.getBoundingClientRect()
        return r.top >= f.top - 1 && r.bottom <= f.bottom + 1
      })()`)
      report.check(
        'щелчок по найденному открывает чат, подгружает раннюю переписку и подсвечивает сообщение на виду',
        flashed !== null && inView === true && (await rows(b)).some((r) => r.active),
        JSON.stringify({ flashed: flashed !== null, inView })
      )
      await b.shot('2-b-search-jump')
      report.check('поле поиска не очистилось: можно открыть другое найденное', (await b.eval(`${q('chat-search')}.value`)) === 'МАНУЛ')

      // Длинная лента: стоявшая внизу остаётся внизу, когда поле ввода вырастает до десяти строк
      await b.eval(`(() => { const f = ${q('feed')}; f.scrollTop = f.scrollHeight; return true })()`)
      await sleep(400)
      await b.type('composer-input', Array.from({ length: 30 }, (_, i) => 'строка ' + (i + 1)).join('\n'))
      await sleep(400)
      const pinned = await b.eval(`(() => {
        const f = ${q('feed')}
        return { below: Math.round(f.scrollHeight - f.scrollTop - f.clientHeight), scrolls: f.scrollHeight > f.clientHeight * 2, field: ${q('composer-input')}.getBoundingClientRect().height }
      })()`)
      await b.type('composer-input', '')
      report.check(
        'длинная лента, стоявшая внизу, осталась внизу, когда поле выросло до десяти строк',
        pinned.scrolls === true && pinned.below < 4 && pinned.field > 150,
        'под краем ' + pinned.below + ' точек, поле ' + pinned.field
      )

      // Найденное обновляется само, пока поиск открыт
      await a.send('Второй манул пришёл')
      const live = await b.waitFor(`document.querySelectorAll('[data-testid="found-message"]').length === 2`, 'новое найденное', 20000).catch(() => false)
      const both = await rows(b)
      report.check('новое сообщение появляется в найденном само, новые первыми', live === true && both[0].text === 'Второй манул пришёл', JSON.stringify(both.map((r) => r.text)))
      const second = await a.eval(`window.bridge.request('feed.read', { id: '${pairOnA}', limit: 1, before: null }).then((r) => r.result.entries[0])`)
      await a.eval(`window.bridge.request('msg.remove', { id: '${pairOnA}', pos: ${second.pos}, scope: 'all' })`)
      const gone = await b.waitFor(`document.querySelectorAll('[data-testid="found-message"]').length === 1`, 'убранное пропало', 20000).catch(() => false)
      report.check('убранное у всех пропадает из найденного', gone === true)
      await b.eval(`window.bridge.request('msg.edit', { id: '${pairOnB}', pos: ${manul[0].pos}, text: 'Манул ушёл спать' })`)
      await b.waitMessage('Манул ушёл спать', {}, 20000)
      const edited = await search(b, 'спать')
      const old = await search(b, 'ждёт')
      report.check('исправленное находится по новому тексту, по прежнему — нет', edited.length === 1 && edited[0].text === 'Манул ушёл спать' && !old.some((r) => r.text.includes('Манул')), JSON.stringify([edited, old]))

      // Название чата встречается и в переписке: два раздела, «Чаты» сверху
      const title = (await b.eval(`${q('chat-title')}.textContent`)) || ''
      await a.send('Меня зовут ' + title)
      await b.waitMessage('Меня зовут ' + title)
      await search(b, title)
      await b.waitFor(`!!${q('found-messages-heading')}`, 'раздел сообщений', 10000).catch(() => {})
      const order = await b.eval(`[...${q('chat-list')}.querySelectorAll('[role="heading"]')].map((el) => el.textContent)`)
      report.check(
        'совпало и название чата, и сообщение: разделы «Чаты» и «Сообщения», чаты сверху',
        title !== '' && order.join() === 'Чаты,Сообщения' && (await b.chats()).length > 0 && (await rows(b)).some((r) => r.text === 'Меня зовут ' + title),
        title + ' / ' + JSON.stringify(order)
      )
      await b.click('chat-search-clear')
      await sleep(300)
      report.check('крестик очищает поиск: снова все чаты, найденного нет', (await rows(b)).length === 0 && !(await b.has('found-messages-heading')) && (await b.chats()).length === 2)
    }

    // ---------------------------------------------------------------
    report.step('8г3. Поиск по открытому чату: лупа, Ctrl+F, «3 из 12», стрелки, подсветка')
    {
      await b.clickSel(chatItem(profileA.address))
      await b.waitMessage('Заполнение 110')
      // Что видно в строке поиска и что подсвечено в ленте
      const find = (app) =>
        app.eval(`(() => {
          const bar = ${q('chat-find')}
          const marks = (name) => { const h = CSS.highlights.get(name); return h ? [...h].map((r) => r.toString()) : null }
          return {
            open: !!bar,
            count: bar ? ${q('chat-find-count')}.textContent : null,
            older: bar ? !${q('chat-find-older')}.disabled : null,
            newer: bar ? !${q('chat-find-newer')}.disabled : null,
            focused: document.activeElement === ${q('chat-find-input')},
            all: marks('kot-found'),
            current: marks('kot-found-current')
          }
        })()`)
      const waitFind = async (app, test, timeout = 15000) => {
        const started = Date.now()
        let last = null
        while (Date.now() - started < timeout) {
          last = await find(app)
          if (test(last)) return last
          await sleep(150)
        }
        return last
      }
      const key = (app, init) =>
        app.eval(`${q('chat-find-input')}.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, ${JSON.stringify(init)})))`)
      const flashedText = async (app) => ((await app.messages()).find((m) => m.flash) || {}).text || null
      const inView = (app, text) =>
        app.eval(`(() => {
          const el = [...document.querySelectorAll('[data-testid="message"]')].find((m) => (m.querySelector('[data-testid="message-text"]') || {}).textContent === ${JSON.stringify(text)})
          const box = ${q('feed')}
          if (!el || !box) return false
          const r = el.getBoundingClientRect()
          const f = box.getBoundingClientRect()
          return r.top >= f.top - 1 && r.bottom <= f.bottom + 1
        })()`)

      await b.click('chat-find-open')
      const opened = await waitFind(b, (f) => f.open && f.focused)
      report.check('лупа в шапке открывает строку поиска над лентой, курсор сразу в ней', opened.open && opened.focused && opened.count === '', JSON.stringify(opened))

      // «заполнение 10»: 10, 100–109 и 110 — двенадцать сообщений, самое новое — 110
      await b.type('chat-find-input', 'ЗАПОЛНЕНИЕ 10')
      const first = await waitFind(b, (f) => f.count === '1 из 12')
      await b.waitMessageBy('Заполнение 110', (m) => m !== null && m.flash, 10000)
      report.check(
        '«1 из 12»: переход к самому новому найденному, оба слова в нём подсвечены ярче, остальные места — бледнее',
        first.count === '1 из 12' && first.current !== null && first.current.join() === 'Заполнение,10' && first.all !== null && first.all.length > 0 && first.older && !first.newer,
        JSON.stringify(first)
      )
      await b.shot('2-b-find')
      await key(b, { key: 'Enter' })
      const second = await waitFind(b, (f) => f.count === '2 из 12')
      const flashed2 = await b.waitMessageBy('Заполнение 109', (m) => m !== null && m.flash, 10000)
      report.check('Enter — к более раннему: «2 из 12», «Заполнение 109» подсвечено', second.count === '2 из 12' && flashed2 !== null && second.current.join() === 'Заполнение,10', JSON.stringify(second))
      await key(b, { key: 'ArrowDown' })
      const back = await waitFind(b, (f) => f.count === '1 из 12')
      report.check('↓ — обратно к более позднему: «1 из 12»', back.count === '1 из 12' && (await flashedText(b)) !== null)
      await key(b, { key: 'Enter', shiftKey: true })
      report.check('у самого нового дальше вниз некуда: Shift+Enter ничего не меняет', (await find(b)).count === '1 из 12')

      // Самое раннее найденное — далеко вверху, за первой сотней сообщений: лента подгружается
      for (let i = 0; i < 11; i++) {
        await b.click('chat-find-older')
        await waitFind(b, (f) => f.count === i + 2 + ' из 12', 10000)
      }
      const oldest = await waitFind(b, (f) => f.count === '12 из 12' && !f.older)
      const flashed10 = await b.waitMessageBy('Заполнение 10', (m) => m !== null && m.flash, 15000)
      report.check(
        'кнопкой ↑ до самого раннего: «12 из 12», лента подгрузилась, «Заполнение 10» на виду, дальше вверх некуда',
        oldest.count === '12 из 12' && !oldest.older && oldest.newer && flashed10 !== null && (await inView(b, 'Заполнение 10')),
        JSON.stringify(oldest)
      )

      // Новое сообщение с найденными словами: счёт растёт, а лента не прыгает к нему
      await a.send('Заполнение 10 ещё раз')
      const grown = await waitFind(b, (f) => f.count === '13 из 13', 20000)
      report.check('пришло новое с теми же словами: «13 из 13», переход остался на прежнем сообщении', grown.count === '13 из 13' && (await inView(b, 'Заполнение 10')), JSON.stringify(grown))

      await b.type('chat-find-input', 'жираф')
      const none = await waitFind(b, (f) => f.count === 'Ничего не нашлось')
      report.check('ничего нет — так и написано, стрелки не нажимаются, подсветки нет', none.count === 'Ничего не нашлось' && !none.older && !none.newer && (none.all === null || none.all.length === 0), JSON.stringify(none))
      await b.type('chat-find-input', 'з')
      report.check('по одной букве не ищется: счёта нет', (await waitFind(b, (f) => f.count === '')).count === '')

      // Ctrl+F, когда строка уже открыта, а курсор в поле сообщения: курсор возвращается в поиск, набранное выделено
      await b.type('chat-find-input', 'манул')
      await waitFind(b, (f) => /из/.test(f.count))
      await b.eval(`${q('composer-input')}.focus()`)
      await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'а', code: 'KeyF', ctrlKey: true, bubbles: true, cancelable: true }))`)
      const refocused = await waitFind(b, (f) => f.focused)
      const selected = await b.eval(`(() => { const el = ${q('chat-find-input')}; return el.value.slice(el.selectionStart, el.selectionEnd) })()`)
      report.check('Ctrl+F в русской раскладке снова ставит курсор в поиск и выделяет набранное', refocused.focused && selected === 'манул', selected)

      await key(b, { key: 'Escape' })
      const closed = await waitFind(b, (f) => !f.open)
      const composerFocused = await b.eval(`document.activeElement === ${q('composer-input')}`)
      report.check('Esc закрывает поиск, подсветка уходит, курсор — в поле сообщения', !closed.open && closed.all === null && closed.current === null && composerFocused === true, JSON.stringify(closed))

      await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, bubbles: true, cancelable: true }))`)
      const again = await waitFind(b, (f) => f.open && f.focused)
      report.check('Ctrl+F открывает поиск снова, пустым', again.open && (await b.eval(`${q('chat-find-input')}.value`)) === '')
      await b.click('chat-find-close')
      report.check('крестик закрывает поиск', !(await waitFind(b, (f) => !f.open)).open)
    }

    // ---------------------------------------------------------------
    report.step('8д. Темы и меню')
    const themeOf = (app) => app.eval(`document.documentElement.dataset.theme`)
    const bodyColor = (app) => app.eval(`getComputedStyle(document.body).backgroundColor`)
    // Тема из системы: выбора ещё не было
    const themeBefore = await themeOf(a)
    await a.openMenu()
    const current = () => a.eval(`(${q('theme-current')} || {}).textContent`)
    report.check('пункт «Тема» стоит в меню, справа — «Как в системе»', ['light', 'dark'].includes(themeBefore) && (await current()) === 'Как в системе', themeBefore)
    await a.click('theme-button')
    const options = await a.waitFor(`(() => { const all = [...document.querySelectorAll('[data-testid="theme-option"]')]; return all.length > 0 && all.map((el) => el.dataset.choice + ':' + el.textContent.trim()) })()`, 'список тем')
    report.check(
      'по нажатию раскрываются пять тем с образцами',
      options.join() === 'system:Как в системе,light:Светлая,dark:Тёмная,manul:Манул,busya:Буся' &&
        (await a.eval(`document.querySelectorAll('[data-testid="theme-option"] [data-theme], [data-testid="theme-option"] span > [data-theme]').length`)) >= 5,
      options.join(', ')
    )
    const painted = {}
    for (const choice of ['light', 'dark', 'manul', 'busya']) {
      await a.chooseTheme(choice)
      painted[choice] = (await themeOf(a)) + ' ' + (await bodyColor(a))
      await a.shot('2-a-menu-' + choice)
    }
    report.check(
      'каждая тема ставится сразу и красит окно по-своему',
      Object.entries(painted).every(([choice, got]) => got.startsWith(choice + ' ')) && new Set(Object.values(painted).map((got) => got.split(' ').slice(1).join(' '))).size === 4,
      JSON.stringify(painted)
    )
    const themeMarked = await a.eval(`[...document.querySelectorAll('[data-testid="theme-option"][aria-checked="true"]')].map((el) => el.dataset.choice).join()`)
    report.check('меню после выбора остаётся открытым, отмечена выбранная тема, справа от «Тема» её название', (await a.has('menu')) && (await a.has('my-address-copy')) && (await a.has('settings-button')) && themeMarked === 'busya' && (await current()) === 'Буся', themeMarked)

    await a.eval(`${q('menu')}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`)
    const menuClosedByClick = await a.waitFor(`!${q('menu')}`, 'меню закрыто', 5000).catch(() => false)
    await a.openMenu()
    await a.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const menuClosedByKey = await a.waitFor(`!${q('menu')}`, 'меню закрыто', 5000).catch(() => false)
    report.check('меню закрывается нажатием мимо него и клавишей Esc', menuClosedByClick === true && menuClosedByKey === true)
    await a.shot('2-a-chat-busya')
    await a.chooseTheme('manul')
    await a.closeMenu()
    await a.shot('2-a-chat-manul')

    // ---------------------------------------------------------------
    report.step('8д00. Окно настроек: разделы, фон чата, звуки, камера и микрофон')
    {
      const section = (id) => a.clickSel(`[data-testid="settings-tab"][data-section="${id}"]`).then(() => a.waitFor(`(${q('settings')} || { dataset: {} }).dataset.section === '${id}'`, 'раздел ' + id))
      await a.openMenu()
      report.check(
        'в меню пункт «Настройки»; имени, устройств и кода-пароля отдельными пунктами больше нет, «Тема» осталась',
        (await a.has('settings-button')) && (await a.has('theme-button')) && !(await a.has('my-name-button')) && !(await a.has('devices-button')) && !(await a.has('passcode-button'))
      )
      await a.click('settings-button')
      await a.waitFor(`!!${q('settings')}`, 'окно настроек')
      const tabs = await a.eval(`[...document.querySelectorAll('[data-testid="settings-tab"]')].map((el) => el.dataset.section + ':' + el.textContent.trim()).join()`)
      report.check(
        'семь разделов по порядку, открыт «Профиль»',
        tabs === 'profile:Профиль,devices:Мои устройства,passcode:Код-пароль,look:Оформление,calls:Камера и микрофон,sounds:Звуки и уведомления,update:Обновление' &&
          (await a.eval(`${q('settings')}.dataset.section`)) === 'profile' &&
          (await a.eval(`${q('my-name-input')}.value`)) === 'Алиса Кузнецова',
        tabs
      )
      await a.shot('2-a-settings-profile')

      // Обновление (с 0.17.0). Из проекта Kot не обновляется: новее версии нет, «Проверить сейчас» отвечает тем же.
      // Заметки о выпусках встроены в сборку: последняя версия открыта, прежние под раскрывающимся блоком
      await section('update')
      const ownVersion = require('../package.json').version
      const updateView = () =>
        a.eval(`(() => {
          const latest = ${q('update-notes')}
          const first = document.querySelector('[data-testid="update-older-version"]')
          return {
            state: ${q('update-settings')}.dataset.state,
            current: ${q('update-current')}.textContent,
            latest: latest && latest.dataset.version,
            items: latest ? latest.querySelectorAll('li').length : 0,
            bold: latest ? latest.querySelectorAll('b').length : 0,
            older: document.querySelectorAll('[data-testid="update-older-version"]').length,
            open: ${q('update-older')}.open,
            // Содержимое закрытого <details> Chromium прячет через content-visibility, offsetParent у него остаётся
            olderShown: !!first && first.checkVisibility()
          }
        })()`)
      const updateBefore = await updateView()
      report.check(
        'раздел «Обновление»: работающая версия, новее нет, заметки о ней открыты, прежние свёрнуты',
        updateBefore.state === 'none' &&
          updateBefore.current.includes(ownVersion) &&
          updateBefore.latest === ownVersion &&
          updateBefore.items > 0 &&
          updateBefore.bold > 0 &&
          updateBefore.older > 10 &&
          updateBefore.open === false &&
          updateBefore.olderShown === false,
        JSON.stringify(updateBefore)
      )
      await a.click('update-check')
      const checkedText = await a.waitFor(`/Проверено в \\d\\d:\\d\\d/.test(${q('update-status')}.textContent) && ${q('update-status')}.textContent`, 'проверено', 10000).catch(() => '')
      await a.clickSel('[data-testid="update-older"] summary')
      const updateAfter = await updateView()
      report.check('«Проверить сейчас» отвечает, прежние версии раскрываются', checkedText !== '' && updateAfter.open === true && updateAfter.olderShown === true, checkedText)
      await a.shot('2-a-settings-update')

      // Оформление: тема и фон
      await section('look')
      await a.clickSel('[data-testid="settings-theme"][data-choice="busya"]')
      await a.waitFor(`document.documentElement.dataset.theme === 'busya'`, 'тема Буся из настроек')
      report.check('тему можно выбрать и в настройках: ставится сразу', (await themeOf(a)) === 'busya' && (await a.eval(`localStorage.getItem('messenger.theme')`)) === 'busya')
      const wallpapers = await a.eval(`[...document.querySelectorAll('[data-testid="wallpaper"]')].map((el) => el.dataset.id).join()`)
      report.check('девять фонов: восемь готовых и своя картинка, выбран «Как у темы»', wallpapers === 'theme,sea,sunset,lavender,mint,night,paws,plain,custom' && (await a.eval(`${q('wallpapers')}.dataset.choice`)) === 'theme', wallpapers)
      const mainBackground = () => a.eval(`getComputedStyle(document.querySelector('main')).backgroundImage`)
      const themeBackground = await mainBackground()
      await a.clickSel('[data-testid="wallpaper"][data-id="sea"]')
      await a.waitFor(`document.documentElement.dataset.wallpaper === 'sea'`, 'фон «Море»')
      const seaBackground = await mainBackground()
      report.check(
        'фон «Море» ставится сразу под ленту и запоминается',
        seaBackground !== themeBackground && /gradient/.test(seaBackground) && (await a.eval(`localStorage.getItem('kot.wallpaper')`)) === 'sea',
        seaBackground.slice(0, 80)
      )
      // Чем закрашена сама страница: эту полосу видно справа, пока окно тянут за край (tokens.css)
      const pageColor = async () => ((await a.eval(`getComputedStyle(document.documentElement).backgroundColor`)).match(/[\d.]+/g) || []).map(Number)
      const seaEdge = await pageColor()
      report.check('страница закрашена под край фона «Море»', seaEdge.slice(0, 3).join() === '20,52,77', seaEdge.join())
      await a.shot('2-a-settings-look-sea')
      // Своя картинка: не картинку окно не берёт, большую уменьшает
      const pickWallpaper = (make) =>
        a.eval(`(async () => {
          const file = await (${make})()
          const transfer = new DataTransfer()
          transfer.items.add(file)
          const input = ${q('wallpaper-file')}
          input.files = transfer.files
          input.dispatchEvent(new Event('change', { bubbles: true }))
          return file.size
        })()`)
      await pickWallpaper(`async () => new File(['просто текст'], 'note.txt', { type: 'text/plain' })`)
      const notPicture = await a.waitFor(`(${q('wallpaper-error')} || {}).textContent`, 'отказ на не картинку', 10000).catch(() => '')
      report.check('не картинку фоном не поставить: окно объясняет почему', /не картинка/.test(notPicture) && (await a.eval(`document.documentElement.dataset.wallpaper`)) === 'sea', notPicture)
      await pickWallpaper(`async () => {
        const canvas = new OffscreenCanvas(4000, 2400)
        const g = canvas.getContext('2d')
        const fill = g.createLinearGradient(0, 0, 4000, 2400)
        fill.addColorStop(0, '#f2a65a')
        fill.addColorStop(1, '#5a7bf2')
        g.fillStyle = fill
        g.fillRect(0, 0, 4000, 2400)
        return new File([await canvas.convertToBlob({ type: 'image/png' })], 'big.png', { type: 'image/png' })
      }`)
      await a.waitFor(`document.documentElement.dataset.wallpaper === 'custom'`, 'своя картинка', 20000).catch(() => false)
      const custom = await a.eval(`(async () => {
        const stored = localStorage.getItem('kot.wallpaper.image') || ''
        const img = new Image()
        img.src = stored
        await img.decode().catch(() => {})
        const layers = getComputedStyle(document.querySelector('main')).backgroundImage
        // Первый слой — затемнение (в тёмной теме 38 %), второй — сама картинка
        return { mime: stored.slice(0, 15), width: img.naturalWidth, height: img.naturalHeight, kb: Math.round(stored.length / 1024), dim: layers.slice(0, 40), picture: /url\\("data:image\\/jpeg/.test(layers) }
      })()`)
      report.check(
        'своя картинка встала фоном, уменьшена до 1920 точек и ужата в JPEG',
        custom.mime === 'data:image/jpeg' && custom.width === 1920 && custom.height === 1152 && custom.picture && /0\.38/.test(custom.dim) && (await a.has('wallpaper-error')) === false,
        JSON.stringify(custom)
      )
      // color-mix отдаёт доли единицы, а не 0–255. Ждём правый край перелива, затемнённый на 38 %
      const customEdge = (await a.waitFor(`document.documentElement.style.getPropertyValue('--wallpaper-image-edge')`, 'цвет края', 10000).catch(() => '')) && (await pageColor()).slice(0, 3)
      const edge = customEdge === '' ? [] : customEdge.map((value) => (Math.max(...customEdge) <= 1 ? value * 255 : value))
      report.check('и под край своей картинки', edge.length === 3 && [73, 81, 133].every((value, i) => Math.abs(value - edge[i]) < 12), edge.map(Math.round).join())
      await a.shot('2-a-settings-look-custom')

      // Звуки
      await section('sounds')
      const kinds = await a.eval(`[...document.querySelectorAll('[data-testid="sound-kind"]')].map((el) => el.dataset.kind + ':' + el.dataset.tune + ':' + el.dataset.volume).join()`)
      report.check('звуки: сообщение, звонок, видеозвонок и гудки; у каждого свой выбор и громкость', kinds === 'message:chime:80,call:melody:80,video:bells:80,outgoing:beep:80', kinds)
      const soundKind = (kind) => `[data-testid="sound-kind"][data-kind="${kind}"]`
      const tunesOf = await a.eval(`[...document.querySelectorAll('${soundKind('message')} option')].map((el) => el.value).join()`)
      report.check('для сообщения есть «Мяу» и «Без звука»', /meow/.test(tunesOf) && /none/.test(tunesOf), tunesOf)
      const soundCount = () => a.eval(`Number(document.documentElement.dataset.soundCount || 0)`)
      const soundLast = () => a.eval(`document.documentElement.dataset.soundLast || ''`)
      const setInSound = (kind, part, value) =>
        a.eval(`(() => {
          const el = document.querySelector('${soundKind(kind)} [data-testid="${part}"]')
          const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))})
          el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
        })()`)
      const beforeMeow = await soundCount()
      await setInSound('message', 'sound-tune', 'meow')
      await setInSound('message', 'sound-volume', 50)
      await a.waitFor(`document.querySelector('${soundKind('message')}').dataset.volume === '50'`, 'громкость сообщения')
      report.check(
        'выбрали «Мяу» — он сразу прозвучал; громкость 50% запомнена',
        (await soundCount()) === beforeMeow + 1 && (await soundLast()) === 'message:meow' && (await a.eval(`localStorage.getItem('kot.sound.message')`)) === '{"tune":"meow","volume":0.5}',
        (await soundLast()) + ' ' + (await a.eval(`localStorage.getItem('kot.sound.message')`))
      )
      await a.clickSel(`${soundKind('video')} [data-testid="sound-play"]`)
      report.check('«Послушать» играет звук видеозвонка', (await soundLast()) === 'video:bells' && (await a.has('sound-play')))
      await setInSound('outgoing', 'sound-tune', 'none')
      report.check(
        '«Без звука»: слушать нечего, громкость не двигается',
        (await a.eval(`document.querySelector('${soundKind('outgoing')} [data-testid="sound-play"]').disabled && document.querySelector('${soundKind('outgoing')} [data-testid="sound-volume"]').disabled`)) === true
      )
      await setInSound('outgoing', 'sound-tune', 'beep')
      await a.shot('2-a-settings-sounds')

      // Камера и микрофон: выбор и проверка
      await section('calls')
      const cameras = await a.waitFor(`(() => { const el = ${q('settings-camera')}; return !!el && !el.disabled && [...el.options].map((o) => o.value) })()`, 'список камер', 15000).catch(() => [])
      const mics = await a.eval(`[...${q('settings-mic')}.options].map((o) => o.value)`)
      report.check('камеры и микрофоны перечислены', cameras.length >= 2 && mics.length >= 1, 'камер ' + cameras.length + ', микрофонов ' + mics.length)
      await a.choose('settings-camera', cameras[1])
      report.check('выбранная камера запомнена: с неё начнётся звонок', (await a.eval(`localStorage.getItem('messenger.camera')`)) === cameras[1])
      // Какие камеры и микрофоны включались: в конце все должны быть выключены
      await a.eval(`(() => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        window.checkStreams = []
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await real(constraints)
          window.checkStreams.push(stream)
          return stream
        }
      })()`)
      const allEnded = `window.checkStreams.length > 0 && window.checkStreams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'))`
      await a.click('settings-camera-check')
      const preview = await a.waitFor(`(() => { const v = ${q('settings-camera-preview')}; return !!v && v.videoWidth > 0 && v.videoWidth + 'x' + v.videoHeight })()`, 'картинка с камеры', 15000).catch(() => false)
      // Пока экран компьютера заперт, Chromium не даёт камеру никому. Объяснение окна читаем сейчас: проверка микрофона его уберёт
      const refusal = preview ? '' : await a.eval(`(${q('call-devices-error')} || {}).textContent || ''`)
      await a.click('settings-mic-check')
      const micLive = await a.waitFor(`!!${q('settings-mic-level')}`, 'шкала микрофона', 15000).catch(() => false)
      await a.shot('2-a-settings-calls')
      await a.click('settings-camera-check')
      await a.click('settings-mic-check')
      const checksOff = await a.waitFor(`!${q('settings-camera-preview')} && !${q('settings-mic-live')}`, 'проверка закончена', 5000).catch(() => false)
      report.check('«Проверить» показывает картинку с камеры и громкость микрофона, «Закончить» их выключает', !!preview && micLive === true && checksOff === true, preview || 'картинки нет: ' + refusal + '. Если экран компьютера был заперт, дело в этом')
      const endedByButton = await a.eval(allEnded)
      await a.choose('settings-camera', cameras[0])
      await a.click('settings-camera-check')
      await a.click('settings-mic-check')
      await a.waitFor(`!!${q('settings-camera-preview')} && !!${q('settings-mic-live')}`, 'проверка снова идёт', 15000).catch(() => false)
      await a.click('dialog-close')
      await a.waitFor(`!${q('dialog')}`, 'настройки закрыты')
      const endedByClose = await a.waitFor(allEnded, 'камера и микрофон выключены', 5000).catch(() => false)
      report.check(
        'камера и микрофон выключаются и кнопкой, и когда настройки закрыли посреди проверки',
        endedByButton === true && endedByClose === true,
        'включались ' + (await a.eval(`window.checkStreams.length`)) + ' раз'
      )
      await a.eval(`delete navigator.mediaDevices.getUserMedia`)

      // Звук нового сообщения
      await a.clickSel(chatItem(profileB.address))
      await b.clickSel(chatItem(profileA.address))
      // Чат открыт и окно перед глазами: тихо
      await a.eval(`(() => {
        document.hasFocus = () => true
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      })()`)
      let heard = await soundCount()
      await b.send('Звук: этот чат открыт')
      await a.waitMessage('Звук: этот чат открыт')
      await sleep(800)
      report.check('сообщение в открытый чат, на который смотрят, не звучит', (await soundCount()) === heard)
      await a.eval(`(() => {
        delete document.hasFocus
        delete document.visibilityState
      })()`)
      await sleep(1600)
      heard = await soundCount()
      await b.send('Звук: окно спрятано')
      await a.waitMessage('Звук: окно спрятано')
      await a.waitFor(`Number(document.documentElement.dataset.soundCount || 0) > ${heard}`, 'звук сообщения', 5000).catch(() => false)
      report.check('окно спрятано: новое сообщение звучит выбранным звуком', (await soundCount()) === heard + 1 && (await soundLast()) === 'message:meow', await soundLast())
      // Несколько фото, отправленных сразу, приходят отдельными сообщениями: это одна новость, и звук один
      await sleep(1600)
      heard = await soundCount()
      for (let i = 1; i <= 5; i++) {
        await b.send('Звук: пачка ' + i)
        await a.waitMessage('Звук: пачка ' + i)
        await sleep(400)
      }
      await sleep(800)
      report.check('несколько сообщений подряд звучат один раз', (await soundCount()) === heard + 1, 'звуков ' + ((await soundCount()) - heard))
      await sleep(1600)
      heard = await soundCount()
      await a.send('Звук: своё не звучит')
      await b.waitMessage('Звук: своё не звучит')
      await sleep(800)
      report.check('своё сообщение не звучит', (await soundCount()) === heard)

      // ---------------------------------------------------------------
      // Профиль (с 0.16.0): аватарка, строка о себе, состояние. Б видит это у себя
      await a.menu('settings-button')
      await section('profile')
      const presenceOptions = await a.eval(`[...document.querySelectorAll('[data-testid="presence-option"]')].map((el) => el.dataset.state + ':' + el.textContent.trim() + ':' + el.getAttribute('aria-checked')).join()`)
      report.check(
        'в профиле аватарка, имя, о себе, четыре состояния (выбрано «В сети») и время в сети',
        (await a.has('avatar-choose')) &&
          (await a.has('my-name-input')) &&
          (await a.has('about-input')) &&
          presenceOptions === 'online:В сети:true,away:Нет на месте:false,busy:Много дел:false,dnd:Не беспокоить:false' &&
          (await a.eval(`${q('seen-switch')}.getAttribute('aria-checked')`)) === 'true',
        presenceOptions
      )
      // Выключатель «прочитано» (с 0.22.0): у А пропадают и уже полученные отметки, включили — вернулись
      const marksAt = () => a.eval(`document.querySelectorAll('[data-testid="message"][data-read]').length`)
      const marksBefore = await marksAt()
      const readsOn = await a.eval(`${q('reads-switch')}.getAttribute('aria-checked')`)
      await a.click('reads-switch')
      await a.waitFor(`${q('reads-switch')}.getAttribute('aria-checked') === 'false'`, 'выключатель «прочитано» выключен')
      const marksOff = await a.waitFor(`document.querySelectorAll('[data-testid="message"][data-read]').length === 0`, 'отметок нет', 10000).catch(() => false)
      await a.click('reads-switch')
      await a.waitFor(`${q('reads-switch')}.getAttribute('aria-checked') === 'true'`, 'выключатель «прочитано» включён')
      const marksBack = await a.waitFor(`document.querySelectorAll('[data-testid="message"][data-read]').length === ${marksBefore}`, 'отметки вернулись', 10000).catch(() => false)
      report.check('«Сообщать, что вы прочитали» сначала включено; выключили — не видно и чужих отметок, включили — видно снова', readsOn === 'true' && marksBefore > 0 && marksOff === true && marksBack === true, 'отметок было ' + marksBefore)
      await a.eval(`(async () => {
        const canvas = new OffscreenCanvas(800, 600)
        const g = canvas.getContext('2d')
        g.fillStyle = '#3a6ea5'
        g.fillRect(0, 0, 800, 600)
        g.fillStyle = '#f2c14e'
        g.beginPath()
        g.arc(400, 300, 120, 0, Math.PI * 2)
        g.fill()
        const file = new File([await canvas.convertToBlob({ type: 'image/png' })], 'me.png', { type: 'image/png' })
        const transfer = new DataTransfer()
        transfer.items.add(file)
        const input = ${q('avatar-file')}
        input.files = transfer.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
      const firstCrop = await a.waitFor(`(${q('avatar-stage')} || { dataset: {} }).dataset.crop`, 'окошко обрезки', 10000).catch(() => '')
      report.check('выбранная картинка открывается в окошке: в кружке середина короткой стороны', firstCrop === '100,0,600', firstCrop)
      await a.eval(`(() => {
        const el = ${q('avatar-zoom')}
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '50')
        el.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
      const zoomedCrop = await a.waitFor(`(() => { const c = (${q('avatar-stage')} || { dataset: {} }).dataset.crop; return c !== '100,0,600' && c })()`, 'приближение', 5000).catch(() => '')
      report.check('ползунок приближает: в кружке втрое меньший квадрат той же середины', zoomedCrop === '300,200,200', zoomedCrop)
      await a.shot('2-a-settings-avatar-crop')
      await a.click('avatar-save')
      await a.waitFor(`!${q('avatar-editor')} && !!document.querySelector('[data-testid="settings"] [data-testid="avatar-image"]')`, 'аватарка поставлена', 20000).catch(() => false)
      const ownPhoto = await a.eval(`(async () => {
        const img = document.querySelector('[data-testid="settings"] [data-testid="avatar-image"]')
        if (img === null) return null
        await img.decode().catch(() => {})
        const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
        const g = canvas.getContext('2d')
        g.drawImage(img, 0, 0)
        const [r, gr, b] = g.getImageData(100, 100, 1, 1).data
        return { width: img.naturalWidth, height: img.naturalHeight, middle: r + ',' + gr + ',' + b }
      })()`)
      report.check(
        'аватарка — вырезанный квадрат: 200 на 200 точек, в середине жёлтый круг',
        ownPhoto !== null && ownPhoto.width === 200 && ownPhoto.height === 200 && /^24[0-9],19[0-9],7[0-9]$/.test(ownPhoto.middle),
        JSON.stringify(ownPhoto)
      )
      await a.type('about-input', '  Пишу   диплом, отвечаю вечером ')
      await a.click('about-submit')
      await a.waitFor(`!!${q('about-saved')}`, 'строка о себе записана')
      report.check('строку о себе ядро сводит к одному пробелу между словами', (await a.eval(`${q('about-input')}.value`)) === 'Пишу диплом, отвечаю вечером')
      await a.clickSel('[data-testid="presence-option"][data-state="busy"]')
      await a.waitFor(`(${sel('[data-testid="presence-option"][data-state="busy"]')} || {}).getAttribute?.('aria-checked') === 'true'`, 'состояние «Много дел»')
      await a.shot('2-a-settings-profile-filled')
      await a.click('dialog-close')
      await a.openMenu()
      report.check('в меню свой кружок с аватаркой и оранжевой точкой «Много дел»', await a.eval(`(() => { const el = document.querySelector('[data-testid="menu"] [data-testid="avatar"]'); return !!el && el.dataset.photo === 'yes' && el.dataset.state === 'busy' })()`))
      await a.closeMenu()

      // У Б: кружок А в списке и в шапке, состояние под именем, профиль по нажатию
      const headOfA = `${chatItem(profileA.address)} [data-testid="avatar"]`
      const photoAtB = await b
        .waitFor(`(() => { const img = document.querySelector('${headOfA} [data-testid="avatar-image"]'); return !!img && img.complete && img.naturalWidth })()`, 'аватарка А у Б', 30000)
        .catch(() => 0)
      report.check('у Б в списке чатов кружок А с его аватаркой', photoAtB === 200, String(photoAtB))
      const stateAtB = await b.waitFor(`(() => { const t = (${q('chat-state')} || {}).textContent; return t === 'много дел' && t })()`, 'состояние А у Б', 20000).catch(() => '')
      report.check('в шапке чата у Б под именем А — «много дел», в кружке оранжевая точка', stateAtB === 'много дел' && (await b.eval(`${sel(headOfA)}.dataset.state`)) === 'busy', stateAtB)
      await b.click('chat-info')
      await b.waitFor(`!!${q('contact-about')}`, 'профиль А у Б', 20000).catch(() => false)
      const contactAtB = await b.eval(`({ about: (${q('contact-about')} || {}).textContent, presence: (${q('contact-presence')} || {}).textContent, photo: !!document.querySelector('[data-testid="dialog"] [data-testid="avatar-image"]') })`)
      report.check(
        'окно «Собеседник» у Б: крупная аватарка, «О себе» и состояние',
        contactAtB.about === 'Пишу диплом, отвечаю вечером' && contactAtB.presence === 'много дел' && contactAtB.photo,
        JSON.stringify(contactAtB)
      )
      await b.shot('2-b-contact-profile')
      await b.click('dialog-close')

      // «Не беспокоить»: у А сообщения приходят молча
      await a.menu('settings-button')
      await section('profile')
      await a.clickSel('[data-testid="presence-option"][data-state="dnd"]')
      await a.waitFor(`(${sel('[data-testid="presence-option"][data-state="dnd"]')} || {}).getAttribute?.('aria-checked') === 'true'`, 'состояние «Не беспокоить»')
      await a.click('dialog-close')
      await a.waitFor(`!${q('dialog')}`, 'настройки закрыты')
      await sleep(1600)
      heard = await soundCount()
      await b.send('Звук: не беспокоить')
      await a.waitMessage('Звук: не беспокоить')
      await sleep(1200)
      report.check('«Не беспокоить»: сообщение в спрятанное окно приходит без звука', (await soundCount()) === heard)
      // В трее кружок с числом серый, а в списке у чата нет конвертика: число видно, но ничего не кричит
      let lastTray = null
      const quietTray = await waitValue(async () => {
        const state = await a.command({ cmd: 'tray' })
        lastTray = state
        return /^quiet-/.test(state.image) && state
      }, 10000).catch(() => null)
      report.check('«Не беспокоить»: кружок на кнопке в панели задач остаётся, тоже серый', quietTray !== null && quietTray.taskbar !== null && /^quiet-/.test(quietTray.taskbar.image) && !quietTray.taskbar.empty, JSON.stringify(quietTray && quietTray.taskbar))
      const quietRow = await a.eval(`(() => { const row = document.querySelector('${chatItem(profileB.address)}'); return row ? { mail: !!row.querySelector('[data-testid="avatar-mail"]'), fresh: row.dataset.fresh || '', unread: row.dataset.unread || '' } : null })()`)
      report.check(
        '«Не беспокоить»: в трее кружок с числом серый, в списке у чата нет конвертика',
        quietTray !== null && quietTray.quiet === true && quietTray.exists && quietRow !== null && !quietRow.mail && quietRow.unread !== '0',
        JSON.stringify({ quietTray, lastTray, quietRow })
      )
      // Окно А всё ещё спрятано, и это сообщение осталось непрочитанным. Человек открывает окно и видит его:
      // иначе непрочитанное доживёт до проверки трея (шаг 8д0)
      await a.eval(`(() => {
        document.hasFocus = () => true
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
        document.dispatchEvent(new Event('visibilitychange'))
      })()`)
      await a.waitFor(`!document.querySelector('${chatItem(profileB.address)} [data-testid="chat-unread"]')`, 'сообщение прочитано', 10000).catch(() => false)
      await a.eval(`(() => {
        delete document.hasFocus
        delete document.visibilityState
      })()`)
      await b.waitFor(`(${q('chat-state')} || {}).textContent === 'не беспокоить'`, 'у Б «не беспокоить»', 20000).catch(() => false)
      report.check('у Б под именем А — «не беспокоить»', (await b.text('chat-state')) === 'не беспокоить')
      await a.menu('settings-button')
      await section('profile')
      await a.clickSel('[data-testid="presence-option"][data-state="online"]')
      await a.waitFor(`(${sel('[data-testid="presence-option"][data-state="online"]')} || {}).getAttribute?.('aria-checked') === 'true'`, 'состояние «В сети»')
      await a.click('dialog-close')
      await a.waitFor(`!${q('dialog')}`, 'настройки закрыты')
      const onlineAtB = await b.waitFor(`(() => { const t = (${q('chat-state')} || {}).textContent; return t === 'в сети' && t })()`, 'у Б «в сети»', 20000).catch(() => '')
      report.check('снова «В сети»: у Б под именем А — «в сети», точка зелёная', onlineAtB === 'в сети' && (await b.eval(`${sel(headOfA)}.dataset.state`)) === 'online', onlineAtB)

      // Аватарка и состояние прямо в меню (с 0.18.0): щелчок по своему кружку и строка «● В сети ▾» под именем
      await a.openMenu()
      await a.waitFor(`!!${q('menu-avatar')} && !!${q('menu-presence')}`, 'кружок и состояние в меню')
      const quick = await a.eval(`({ state: ${q('menu-presence')}.dataset.state, text: ${q('menu-presence')}.textContent, photo: !!document.querySelector('[data-testid="menu-avatar"] [data-testid="avatar-image"]') })`)
      report.check('в меню свой кружок с аватаркой — это кнопка, под именем — «В сети»', quick.state === 'online' && quick.text.includes('В сети') && quick.photo, JSON.stringify(quick))
      await a.click('menu-presence')
      await a.waitFor(`!!${q('menu-presence-options')}`, 'меню состояний')
      const quickOptions = await a.eval(`[...document.querySelectorAll('[data-testid="menu-presence-option"]')].map((el) => el.dataset.state + ':' + el.getAttribute('aria-checked')).join()`)
      await a.clickSel('[data-testid="menu-presence-option"][data-state="away"]')
      const quickAway = await a.waitFor(`(() => { const st = (${q('menu-presence')} || { dataset: {} }).dataset.state; return st === 'away' && st })()`, 'в меню «Нет на месте»', 10000).catch(() => '')
      const awayAtB = await b.waitFor(`(() => { const t = (${q('chat-state')} || {}).textContent; return t === 'нет на месте' && t })()`, 'у Б «нет на месте»', 20000).catch(() => '')
      report.check(
        'строка под именем открывает четыре состояния; «Нет на месте» ставится сразу, меню остаётся открытым, у Б — «нет на месте»',
        quickOptions === 'online:true,away:false,busy:false,dnd:false' && quickAway === 'away' && !(await a.has('menu-presence-options')) && (await a.has('menu')) && awayAtB === 'нет на месте',
        quickOptions + ' | ' + quickAway + ' | ' + awayAtB
      )
      await a.click('menu-presence')
      await a.clickSel('[data-testid="menu-presence-option"][data-state="online"]')
      await a.waitFor(`(${q('menu-presence')} || { dataset: {} }).dataset.state === 'online'`, 'снова «В сети»', 10000).catch(() => false)
      // Новая аватарка щелчком по кружку: меню закрывается, открывается окно обрезки
      await a.eval(`(async () => {
        const canvas = new OffscreenCanvas(400, 400)
        const g = canvas.getContext('2d')
        g.fillStyle = '#e53935'
        g.fillRect(0, 0, 400, 400)
        const file = new File([await canvas.convertToBlob({ type: 'image/png' })], 'red.png', { type: 'image/png' })
        const transfer = new DataTransfer()
        transfer.items.add(file)
        const input = ${q('menu-avatar-file')}
        input.files = transfer.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
      const quickCrop = await a.waitFor(`(() => { const c = (${q('avatar-stage')} || { dataset: {} }).dataset.crop; return c && c })()`, 'окно обрезки из меню', 10000).catch(() => '')
      const quickDialog = await a.eval(`({ menu: !!${q('menu')}, title: (document.querySelector('[data-testid="dialog"]') || {}).getAttribute?.('aria-label') })`)
      report.check('щелчок по кружку в меню: меню закрылось, открылось окно «Аватарка» с обрезкой', quickCrop === '0,0,400' && !quickDialog.menu && quickDialog.title === 'Аватарка', quickCrop + ' | ' + JSON.stringify(quickDialog))
      await a.click('avatar-save')
      await a.waitFor(`!${q('dialog')}`, 'окно аватарки закрыто', 20000).catch(() => false)
      await a.openMenu()
      const quickPhoto = await a
        .waitFor(
          `(async () => {
            const img = document.querySelector('[data-testid="menu-avatar"] [data-testid="avatar-image"]')
            if (img === null) return false
            await img.decode().catch(() => {})
            const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight)
            const g = canvas.getContext('2d')
            g.drawImage(img, 0, 0)
            const [r, gr, bl] = g.getImageData(img.naturalWidth / 2, img.naturalHeight / 2, 1, 1).data
            return r > 200 && gr < 90 && bl < 90 && r + ',' + gr + ',' + bl
          })()`,
          'красная аватарка в меню',
          20000
        )
        .catch(() => '')
      await a.closeMenu()
      report.check('новая аватарка сразу в меню: кружок красный', typeof quickPhoto === 'string' && quickPhoto !== '', String(quickPhoto))

      await stop(a)
      // А не на связи: у Б время, когда были на связи последний раз
      const seenAtB = await b.waitFor(`(() => { const t = (${q('chat-state')} || {}).textContent || ''; return t.startsWith('в сети сегодня в ') && t })()`, 'у Б «в сети сегодня в …»', 30000).catch(() => '')
      report.check('А вышел: у Б под именем «в сети сегодня в ЧЧ:ММ», точки у кружка нет', /^в сети сегодня в \d\d:\d\d$/.test(seenAtB) && (await b.eval(`${sel(headOfA)}.dataset.state`)) === undefined, seenAtB)
      // Дальше А со значком в трее (шаг 8д0): окно по-прежнему скрыто
      a = launch('a', ['--tray'])
      await a.ready
      await a.waitFor(`!!${q('chat-list')}`, 'окно после перезапуска')
      report.check('после перезапуска тема та же: выбор запомнен на устройстве', (await themeOf(a)) === 'busya', String(await themeOf(a)))
      report.check(
        'и фон тот же: своя картинка под лентой',
        (await a.eval(`document.documentElement.dataset.wallpaper`)) === 'custom' && (await a.eval(`/url\\("data:image\\/jpeg/.test(getComputedStyle(document.querySelector('main')).backgroundImage)`))
      )
      // Дальше в самопроверке фон обычный: снимки окна сравнимы с прежними
      await a.menu('settings-button')
      await section('profile')
      await a.waitFor(`!!document.querySelector('[data-testid="settings"] [data-testid="avatar-image"]')`, 'своя аватарка после перезапуска', 10000).catch(() => false)
      report.check(
        'после перезапуска профиль на месте: аватарка и строка о себе',
        (await a.has('avatar-clear')) && (await a.eval(`${q('about-input')}.value`)) === 'Пишу диплом, отвечаю вечером'
      )
      await section('look')
      await a.clickSel('[data-testid="wallpaper"][data-id="theme"]')
      await a.waitFor(`document.documentElement.dataset.wallpaper === undefined`, 'фон «Как у темы»')
      report.check('«Как у темы» возвращает обычный фон', (await a.eval(`localStorage.getItem('kot.wallpaper')`)) === null && (await mainBackground()) === themeBackground)
      await a.click('dialog-close')
      await a.chooseTheme('manul')
      await a.closeMenu()
    }
    await a.menu('devices-button')
    await a.waitFor(`!!${q('dialog')}`, 'окно «Мои устройства»')
    await a.shot('2-a-devices-manul')
    await a.click('dialog-close')
    await a.chooseTheme('dark')
    await a.closeMenu()
    await a.shot('2-a-chat-dark')
    await a.chooseTheme('system')
    const stored = await a.eval(`localStorage.getItem('messenger.theme')`)
    await a.closeMenu()
    report.check('«Как в системе» возвращает тему системы и забывает выбор', (await themeOf(a)) === themeBefore && stored === null, String(await themeOf(a)) + ' ' + stored)

    // ---------------------------------------------------------------
    report.step('8д0. Трей: крестик прячет окно, Kot работает дальше')
    const trayOf = () => a.command({ cmd: 'tray' })
    const trayFirst = await trayOf()
    report.check('у Kot значок в трее, в подсказке имя', trayFirst.tray && trayFirst.image === 'tray' && trayFirst.tooltip === 'Kot: selftest-a' && trayFirst.unread === 0, JSON.stringify(trayFirst))
    // Меню значка: состояние то же, что в меню окна, и меняется отсюда же. Код-пароля нет — блокировать нечем
    const stateInWindow = async () => {
      await a.openMenu()
      const state = await a.eval(`(${q('menu-presence')} || { dataset: {} }).dataset.state`)
      await a.closeMenu()
      return state
    }
    report.check(
      'в меню значка: открыть, состояние «Не беспокоить», выйти',
      trayFirst.menu.join('; ') === 'Открыть Kot; —; Состояние «Не беспокоить»; —; Выйти',
      trayFirst.menu.join('; ')
    )
    await a.command({ cmd: 'tray', press: 'quiet' })
    const hushed = await waitValue(async () => {
      const state = await trayOf()
      return state.quiet && state
    }, 10000).catch(() => null)
    const hushedWindow = await waitValue(async () => (await stateInWindow()) === 'dnd', 10000).catch(() => false)
    report.check(
      '«Не беспокоить» из трея: в меню отметка, в подсказке режим, то же состояние в окне',
      hushed !== null && hushed.menu.includes('✓ Состояние «Не беспокоить»') && hushed.tooltip === 'Kot: selftest-a · Не беспокоить' && hushed.image === 'tray' && hushedWindow === true,
      JSON.stringify(hushed) + ' ' + hushedWindow
    )
    await a.command({ cmd: 'tray', press: 'quiet' })
    const loudTray = await waitValue(async () => {
      const state = await trayOf()
      return !state.quiet && state
    }, 10000).catch(() => null)
    const loudWindow = await waitValue(async () => (await stateInWindow()) === 'online', 10000).catch(() => false)
    report.check('сняли — вернулось прежнее «В сети», подсказка снова просто имя', loudTray !== null && loudTray.tooltip === 'Kot: selftest-a' && !loudTray.menu.join().includes('✓') && loudWindow === true, JSON.stringify(loudTray) + ' ' + loudWindow)
    // Окно закрывают, как крестиком: главный процесс просит его закрыться. Из страницы так нельзя —
    // window.close() Electron выполняет сразу, без события close. В трей ушло — никто в него не смотрит
    // Чат с Б открыт: прочитанным сообщение станет, когда в окно снова посмотрят
    await a.clickSel(chatItem(profileB.address))
    await a.waitFor(`!!${q('chat')}`, 'чат с Б')
    await a.focus(false)
    await a.command({ cmd: 'window', action: 'close' })
    await sleep(1500)
    const trayClosed = await trayOf()
    report.check('крестик не закрыл Kot: процесс работает, окно спрятано, а не уничтожено', a.child.exitCode === null && trayClosed.tray && !trayClosed.destroyed && !trayClosed.visible, JSON.stringify(trayClosed))
    const toTray = 'Пока окно в трее'
    await b.send(toTray)
    const unreadTray = await waitValue(async () => {
      const state = await trayOf()
      return state.image === 'unread-1' && state
    }, 20000).catch(() => null)
    report.check(
      'сообщение дошло до спрятанного окна: у манула красный кружок с «1», в подсказке число',
      unreadTray !== null && unreadTray.unread === 1 && unreadTray.exists && !unreadTray.quiet && unreadTray.tooltip === 'Kot: selftest-a — непрочитанных: 1' && (await a.waitMessage(toTray)) !== null,
      JSON.stringify(unreadTray)
    )
    const onBar = (state) => (state === null || !state.taskbar ? '' : state.taskbar.image + ', ' + state.taskbar.size + (state.taskbar.empty ? ', пустая' : ''))
    report.check('такой же кружок — на кнопке Kot в панели задач', /^unread-1, (16|20|24|32)$/.test(onBar(unreadTray)), onBar(unreadTray))
    // Значки с числом лежат все: 1–9 и «9+», красные и серые
    const badgeFiles = []
    for (const kind of ['unread', 'quiet']) {
      for (const label of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '9plus']) {
        if (!(await a.command({ cmd: 'tray', image: kind + '-' + label })).exists) badgeFiles.push(kind + '-' + label)
      }
    }
    report.check('все двадцать значков трея с числом на месте', badgeFiles.length === 0, badgeFiles.join(', '))
    // В списке чатов у чата с непрочитанным жирное имя и конвертик на кружке
    const freshRow = await a.eval(`(() => {
      const row = document.querySelector('${chatItem(profileB.address)}')
      const title = row && row.querySelector('[data-testid="chat-item-title"]')
      return row ? { mail: !!row.querySelector('[data-testid="avatar-mail"]'), fresh: row.dataset.fresh || '', weight: title ? getComputedStyle(title).fontWeight : '' } : null
    })()`)
    report.check(
      'в списке у чата с непрочитанным конвертик на кружке и жирное имя',
      freshRow !== null && freshRow.mail && freshRow.fresh === 'true' && Number(freshRow.weight) >= 700,
      JSON.stringify(freshRow)
    )
    await a.focus(true)
    const readTray = await waitValue(async () => {
      const state = await trayOf()
      return state.image === 'tray' && state
    }, 20000).catch(() => null)
    report.check('прочитано — кружок пропал, подсказка снова просто имя', readTray !== null && readTray.unread === 0 && readTray.taskbar === null && readTray.tooltip === 'Kot: selftest-a', JSON.stringify(readTray))
    const readRow = await a.eval(`(() => { const row = document.querySelector('${chatItem(profileB.address)}'); return row ? { mail: !!row.querySelector('[data-testid="avatar-mail"]'), fresh: row.dataset.fresh || '' } : null })()`)
    report.check('прочитано — конвертик пропал', readRow !== null && !readRow.mail && readRow.fresh !== 'true', JSON.stringify(readRow))

    // ---------------------------------------------------------------
    report.step('8д1. Ключ чата: кнопка «Сменить ключ»')
    await a.clickSel(chatItem(profileB.address))
    await b.clickSel(chatItem(profileA.address))
    const keyState = (app) => app.eval(`(${q('chat-key-state')} || {}).textContent || ''`)
    // Лента открытого чата рисуется не сразу
    await a.waitFor(`document.querySelectorAll('[data-testid="message"]').length > 5`, 'лента чата')
    const beforeKey = (await a.messages()).map((m) => m.text)
    await a.click('chat-info')
    report.check('в сведениях о собеседнике сказано, что ключ не менялся', /не менялся/.test(await keyState(a)), await keyState(a))
    await a.click('chat-key-change')
    report.check('кнопка сначала спрашивает: ключ ещё прежний', (await a.has('chat-key-confirm')) && /не менялся/.test(await keyState(a)))
    const shotKey = await a.shot('2-a-chat-key')
    report.check('снимок окна с вопросом не пустой', shotKey.colors > 8, 'цветов ' + shotKey.colors)
    await a.click('chat-key-confirm')
    const keyChanged = await a.waitFor(`/^Сменён сегодня/.test((${q('chat-key-state')} || {}).textContent || '')`, 'ключ сменён', 20000).catch(() => false)
    report.check('ключ сменён, окно говорит когда', keyChanged === true, await keyState(a))
    await a.click('dialog-close')
    await b.click('chat-info')
    const keyAtPeer = await b.waitFor(`/^Сменён сегодня/.test((${q('chat-key-state')} || {}).textContent || '')`, 'новый ключ у Б', 30000).catch(() => false)
    report.check('собеседник получил новый ключ сам', keyAtPeer === true, await keyState(b))
    await b.click('dialog-close')
    await a.send('Под новым ключом от А')
    const newKeyToB = await b.waitMessage('Под новым ключом от А')
    await b.send('Под новым ключом от Б')
    const newKeyToA = await a.waitMessage('Под новым ключом от Б')
    const newKeyFixed = await a.waitMessage('Под новым ключом от А', { fixed: true })
    report.check('сообщения идут в обе стороны, ✓✓ ставятся', newKeyToB !== null && newKeyToA !== null && newKeyFixed !== null)
    const afterKey = (await a.messages()).map((m) => m.text)
    report.check('прежняя переписка на месте и в том же порядке', beforeKey.length > 5 && beforeKey.slice(-5).join('|') === afterKey.slice(0, -2).slice(-5).join('|'), beforeKey.slice(-2).join(' / ') + ' … ' + afterKey.slice(-4).join(' / '))
    report.check('чат в списке один, пояснений о ключе в нём нет', (await a.chats()).filter((chat) => chat.peer === profileB.address).length === 1 && !(await a.has('key-notice')) && !(await b.has('key-notice')))

    // ---------------------------------------------------------------
    report.step('8е. Голосовой звонок')
    const talking = (p) => p !== null && p.stage === 'active' && p.line === 'talking' && /^\d+:\d\d$/.test(p.status)
    const over = (reason) => (p) => p !== null && p.stage === 'ended' && p.reason === reason
    const noPanel = (p) => p === null
    const brief = (p) => (p === null ? 'плашки нет' : [p.title, p.status, p.error].filter(Boolean).join(' / '))
    await a.eval(SPY)
    await b.eval(SPY)
    await a.clickSel(chatItem(profileB.address))
    // У Б открыт другой чат: звонок приходит, что бы ни было открыто
    await b.clickSel(chatItem(unknown))
    await b.waitFor(`(${q('chat')} || { dataset: {} }).dataset.chatId === (${sel(chatItem(unknown))} || { dataset: {} }).dataset.chatId`, 'открыт второй чат')
    report.check('позвонить тому, кто ещё не вошёл в чат, нельзя: кнопка выключена', (await b.eval(`${q('call-button')}.disabled`)) === true)

    await a.click('call-button')
    const atCaller = await a.waitPanel((p) => p !== null && p.stage === 'ringing')
    const atCallee = await b.waitPanel((p) => p !== null && p.stage === 'incoming')
    report.check('у А плашка звонка: у собеседника звонит, ждём ответа', atCaller !== null && atCaller.stage === 'ringing' && /Ждём ответа/.test(atCaller.status), brief(atCaller))
    report.check(
      'у Б звонит, хотя открыт другой чат: видно, кто звонит',
      atCallee !== null && atCallee.stage === 'incoming' && atCallee.title === 'Алиса Кузнецова' && /Звонит вам/.test(atCallee.status),
      brief(atCallee)
    )
    report.check('пока звонят, микрофон Б не включён', (await b.leftovers()).mics === 0)
    report.check('звонят голосом: ответить с видео не предлагают', !(await b.has('call-accept-video')))
    const soundAt = (app) => app.eval(`document.documentElement.dataset.soundLast || ''`)
    report.check('у Б звучит мелодия звонка, у А — гудки', (await soundAt(b)) === 'call:melody' && (await soundAt(a)) === 'outgoing:beep', (await soundAt(b)) + ' / ' + (await soundAt(a)))
    report.check('второй звонок начать нельзя: кнопка у А выключена', (await a.eval(`${q('call-button')}.disabled`)) === true)
    const shotCaller = await a.shot('2-a-call-outgoing')
    const shotCallee = await b.shot('2-b-call-incoming')
    report.check('снимки окон со звонком не пустые', shotCaller.colors > 8 && shotCallee.colors > 8)

    await b.click('call-accept')
    const talkA = await a.waitPanel(talking)
    const talkB = await b.waitPanel(talking)
    report.check('Б ответил: у обоих идёт разговор и время', talking(talkA) && talking(talkB), 'А: ' + brief(talkA) + '; Б: ' + brief(talkB))
    await sleep(3000)
    const soundA = await a.sound()
    const soundB = await b.sound()
    const heard = (sound) => sound !== null && sound.state === 'connected' && sound.packets > 50 && sound.energy > 0
    report.check('А слышит Б: пакеты приняты, в них сигнал, а не тишина', heard(soundA), soundA === null ? '' : 'пакетов ' + soundA.packets + ', энергия ' + soundA.energy.toFixed(4))
    report.check('Б слышит А', heard(soundB), soundB === null ? '' : 'пакетов ' + soundB.packets + ', энергия ' + soundB.energy.toFixed(4))
    report.check(
      'звук идёт напрямую и зашифрован',
      [soundA, soundB].every((sound) => sound !== null && sound.path !== '' && !sound.path.includes('relay') && sound.cipher !== ''),
      soundA === null ? '' : soundA.path + ', ' + soundA.cipher + ', ' + soundA.codec
    )
    // Звук идёт кусками по 10 мс, это 100 пакетов в секунду. По 20 мс, как Chromium делает сам, было бы 50
    const rate = async (app) => {
      const [before, from] = [(await app.sound()).packets, Date.now()]
      await sleep(3000)
      return Math.round((((await app.sound()).packets - before) * 1000) / (Date.now() - from))
    }
    const rates = [await rate(a), await rate(b)]
    report.check('звук идёт короткими кусками в обе стороны: задержка меньше', rates.every((value) => value > 85 && value < 115), rates.join(' и ') + ' пакетов в секунду')
    await a.shot('2-a-call-talking')

    // Выключенный микрофон: собеседник получает тишину. Сколько сигнала пришло к Б за три секунды
    const energyAtB = async () => {
      const before = (await b.sound()).energy
      await sleep(3000)
      return (await b.sound()).energy - before
    }
    const loud = await energyAtB()
    await a.click('call-mute')
    await sleep(1000)
    const mute = await energyAtB()
    const muteShown = await a.eval(`${q('call-mute')}.getAttribute('aria-pressed')`)
    const shotMuted = await a.shot('2-a-call-muted')
    await a.click('call-mute')
    await sleep(1000)
    const loudAgain = await energyAtB()
    report.check(
      'А выключил микрофон: к Б идёт тишина; включил — снова звук',
      loud > 0 && mute < loud / 100 && loudAgain > loud / 10 && muteShown === 'true' && shotMuted.colors > 8,
      [loud, mute, loudAgain].map((value) => value.toFixed(6)).join(' -> ')
    )

    await a.send('пишу во время разговора')
    await b.clickSel(chatItem(profileA.address))
    const during = await b.waitMessage('пишу во время разговора')
    report.check('во время разговора можно писать: сообщение дошло, разговор идёт', during !== null && talking(await b.panel()) && talking(await a.panel()))

    // Микрофон. Настоящих здесь нет: у браузера три подставных, а «подключает» и «вынимает» их сама проверка
    const SECOND = 'Fake Audio Input 2'
    const onlyMic = (label) => (mic) => mic.sent === label && mic.live.length === 1 && mic.live[0] === label
    // Слышно ли А у Б сейчас: за полторы секунды дошёл и звук, и не меньше ста кусков из ста пятидесяти
    const heardNow = async () => {
      const before = await b.sound()
      await sleep(1500)
      const after = await b.sound()
      return after.packets - before.packets > 100 && after.energy > before.energy
    }
    const micText = (mic) => 'на плашке «' + mic.shown + '», звук с «' + mic.sent + '», включено ' + mic.live.length
    const atFirst = await a.mic()
    const loudness = await a.waitFor(`Number(${q('call-mic-level')}.getAttribute('aria-valuenow'))`, 'громкость микрофона', 5000).catch(() => 0)
    report.check(
      'на плашке видно, какой микрофон включён, есть выбор из трёх и полоска громкости',
      atFirst.shown === 'Как в системе' && atFirst.options.length === 3 && loudness > 0 && !atFirst.silent,
      atFirst.options.map((option) => option.name).join(', ') + '; громкость ' + loudness
    )
    await a.plug(`return all.map((d) => (d.kind === 'audioinput' && d.deviceId === 'default' ? { ...d, groupId: 'другой', label: 'Default - Fake Audio Input 1' } : d))`)
    const followed = await a.waitMic((mic) => mic.opened === atFirst.opened + 1 && mic.live.length === 1)
    report.check(
      'в системе выбрали другой микрофон: разговор сам перешёл на него, звук идёт',
      followed.opened === atFirst.opened + 1 && followed.live.length === 1 && followed.shown === 'Fake Audio Input 1 · как в системе' && (await heardNow()),
      micText(followed)
    )
    const second = atFirst.options.find((option) => option.name === SECOND) || { id: '' }
    await a.choose('call-mic', second.id)
    const picked = await a.waitMic(onlyMic(SECOND))
    report.check('А выбрал другой микрофон посреди разговора: звук с него, прежний выключен', onlyMic(SECOND)(picked) && picked.shown === SECOND && (await heardNow()), micText(picked))
    await a.shot('2-a-call-mic')
    await a.plug(`return all.filter((d) => d.label !== '${SECOND}')`, true)
    const fallen = await a.waitMic((mic) => mic.live.length === 1 && mic.sent !== SECOND)
    report.check('выбранный микрофон вынули: звук идёт с того, что в системе', fallen.shown === 'Как в системе' && fallen.live.length === 1 && fallen.sent !== SECOND && (await heardNow()), micText(fallen))
    await a.plug(`return all`)
    const pluggedBack = await a.waitMic(onlyMic(SECOND))
    report.check('вставили обратно: разговор вернулся на выбранный', onlyMic(SECOND)(pluggedBack) && pluggedBack.shown === SECOND && (await heardNow()), micText(pluggedBack))
    await a.plug(`return all.filter((d) => d.kind !== 'audioinput')`, true)
    const without = await a.waitPanel((p) => p !== null && p.error !== '', 8000)
    await a.plug(`return all`)
    const again = await a.waitPanel((p) => p !== null && p.error === '', 8000)
    const revived = await a.waitMic(onlyMic(SECOND))
    report.check(
      'микрофонов не осталось: плашка говорит, что не слышно; подключили — разговор продолжился',
      without !== null && /Микрофон отключился/.test(without.error) && talking(again) && onlyMic(SECOND)(revived) && (await heardNow()),
      brief(without)
    )
    await a.eval(`(() => { window.callSpy.deny = 'NotReadableError'; return true })()`)
    await a.choose('call-mic', 'default')
    const kept = await a.waitPanel((p) => p !== null && p.error !== '', 8000)
    await a.eval(`(() => { window.callSpy.deny = null; return true })()`)
    const stayed = await a.mic()
    report.check('новый микрофон занят: остался прежний, плашка объясняет', /Остался прежний микрофон/.test(kept.error) && onlyMic(SECOND)(stayed) && stayed.shown === SECOND && (await heardNow()), brief(kept))

    await b.click('call-end')
    const doneA = await a.waitPanel(over('hangup'), 10000)
    const doneB = await b.waitPanel(over('hangup'), 10000)
    report.check('Б положил трубку: у обоих «Звонок окончен» и сколько говорили', /^Звонок окончен, \d+:\d\d$/.test((doneA || {}).status) && /^Звонок окончен, \d+:\d\d$/.test((doneB || {}).status), brief(doneA))
    const leftA = await a.leftovers()
    const leftB = await b.leftovers()
    report.check('микрофоны выключены, соединения закрыты', leftA.mics + leftB.mics + leftA.lines + leftB.lines === 0 && leftA.calls === 1 && leftB.calls === 1, JSON.stringify([leftA, leftB]))
    report.check('итог сам уходит с экрана', (await a.waitPanel(noPanel, 8000)) === null && (await b.waitPanel(noPanel, 8000)) === null)

    // Позвонили друг другу в один и тот же миг: выходит один разговор, отвечать никому не надо
    const together = Date.now() + 1000
    for (const app of [a, b]) await app.eval(`setTimeout(() => ${q('call-button')}.click(), ${together} - Date.now()) > 0`)
    const metA = await a.waitPanel(talking)
    const metB = await b.waitPanel(talking)
    await sleep(2000)
    report.check('оба позвонили одновременно: сразу разговор, звук в обе стороны', talking(metA) && talking(metB) && heard(await a.sound()) && heard(await b.sound()), brief(metA) + '; ' + brief(metB))
    await a.click('call-end')
    await a.waitPanel(noPanel, 10000)
    await b.waitPanel(noPanel, 10000)

    // Отказ
    await b.click('call-button')
    await a.waitPanel((p) => p !== null && p.stage === 'incoming')
    await a.click('call-end')
    const declined = await b.waitPanel(over('declined'), 10000)
    report.check('А отказался: у Б «Собеседник отклонил звонок», у А плашки нет', over('declined')(declined) && (await a.waitPanel(noPanel, 5000)) === null, brief(declined))
    await b.click('call-close')

    // Пропущенный
    await a.click('call-button')
    await b.waitPanel((p) => p !== null && p.stage === 'incoming')
    await a.click('call-end')
    report.check('А передумал: у него плашки нет', (await a.waitPanel(noPanel, 5000)) === null)
    await sleep(5000)
    const missed = await b.panel()
    report.check('у Б остался «Пропущенный звонок» со временем, сам он не уходит', over('missed')(missed) && /^Пропущенный звонок, \d\d:\d\d$/.test(missed.status), brief(missed))
    await b.shot('2-b-call-missed')
    await b.click('call-close')
    report.check('крестик его убирает', (await b.waitPanel(noPanel, 5000)) === null)

    // Микрофона нет
    const deny = (app, name) => app.eval(`(() => { window.callSpy.deny = ${JSON.stringify(name)}; return true })()`)
    await deny(a, 'NotFoundError')
    await a.click('call-button')
    const noMic = await a.waitPanel((p) => p !== null && p.error !== '', 10000)
    await sleep(1000)
    report.check('микрофона нет: окно говорит об этом, собеседника не беспокоит', noMic !== null && /Микрофон не найден/.test(noMic.error) && (await b.panel()) === null, brief(noMic))
    await a.shot('2-a-call-no-mic')
    await a.click('call-close')
    await deny(a, null)

    await deny(b, 'NotAllowedError')
    await a.click('call-button')
    await b.waitPanel((p) => p !== null && p.stage === 'incoming')
    await b.click('call-accept')
    const refusedMic = await b.waitPanel((p) => p !== null && p.error !== '', 10000)
    report.check('система не дала микрофон на ответе: окно объясняет, звонок ещё идёт, можно повторить', refusedMic !== null && refusedMic.stage === 'incoming' && /Конфиденциальность/.test(refusedMic.error), brief(refusedMic))
    await deny(b, null)
    await b.eval(`(() => { window.callSpy.dead = true; return true })()`)
    await b.click('call-accept')
    const retried = await b.waitPanel(talking)
    report.check('вторая попытка удалась: разговор пошёл', talking(retried) && talking(await a.waitPanel(talking)), brief(retried))
    const remembered = await a.mic()
    report.check('в новом звонке у А сразу выбранный раньше микрофон', onlyMic(SECOND)(remembered) && remembered.shown === SECOND, micText(remembered))
    const dead = await b.waitMic((mic) => mic.silent)
    const shotDead = await b.shot('2-b-call-mic-silent')
    report.check('микрофон Б не передаёт ничего, даже шума: плашка предупреждает', dead.silent && shotDead.colors > 8)
    await b.eval(`(() => { window.callSpy.dead = false; return true })()`)
    await b.choose('call-mic', second.id === '' ? '' : (await b.mic()).options.find((option) => option.name === SECOND).id)
    const cured = await b.waitMic((mic) => !mic.silent && mic.sent === SECOND)
    await sleep(4000)
    report.check('Б выбрал живой микрофон: предупреждение ушло и не вернулось, А его слышит', !cured.silent && cured.sent === SECOND && !(await b.mic()).silent && heard(await a.sound()), micText(cured))

    // Приложение закрыли посреди разговора
    await stop(b)
    const gone = await a.waitPanel(over('hangup'), 8000)
    report.check('Б закрыл приложение во время разговора: у А звонок окончен сразу', over('hangup')(gone), brief(gone))
    await a.waitPanel(noPanel, 8000)

    const voiceOnly = await a.leftovers()
    report.check('за все голосовые звонки камера не включалась ни разу', (await a.video()).opened === 0 && voiceOnly.cams === 0)

    // ---------------------------------------------------------------
    report.step('8е2. Видеозвонок')
    b = launch('b')
    await b.ready
    await b.eval(SPY)
    await a.clickSel(chatItem(profileB.address))
    await b.clickSel(chatItem(profileA.address))
    const seesPeer = (v) => v.peer && v.frames > 20 && v.played > 20 && v.width > 0
    const large = (p) => p !== null && p.large === true
    const picture = (v) => (v.peer ? 'собеседник' : v.own ? 'своя' : 'нет') + (v.corner ? ' и своя в углу' : '') + ', кадров ' + v.frames + ', ширина ' + v.width + ', камеры: ' + (v.live.join(', ') || 'выключены')
    const chatShown = (app) => app.eval(`getComputedStyle(${q('chat')}).visibility === 'visible'`)
    // Сколько кадров собеседника раскрыто за две секунды
    const flow = async (app) => {
      const before = (await app.video()).frames
      await sleep(2000)
      return (await app.video()).frames - before
    }

    await a.click('video-call-button')
    const videoOut = await a.waitPanel((p) => large(p) && p.stage === 'ringing')
    const videoIn = await b.waitPanel((p) => p !== null && p.stage === 'incoming')
    const selfie = await a.waitVideo((v) => v.own && v.width > 0)
    report.check('А звонит с видео: на месте переписки его собственная картинка, ждём ответа', large(videoOut) && /Ждём ответа/.test(videoOut.status) && selfie.own && selfie.width > 0 && !(await chatShown(a)), brief(videoOut) + '; ' + picture(selfie))
    const answers = (await b.has('call-accept')) && (await b.has('call-accept-video'))
    const videoRing = await b.eval(`document.documentElement.dataset.soundLast || ''`)
    report.check('видеозвонок звучит своей мелодией, не как голосовой', videoRing === 'video:bells', videoRing)
    const quiet = await b.leftovers()
    report.check('у Б видно, что звонят с видео, и можно ответить голосом или с видео; камера и микрофон Б выключены', videoIn !== null && /с видео/.test(videoIn.status) && answers && quiet.mics === 0 && quiet.cams === 0, brief(videoIn))
    await a.shot('2-a-video-outgoing')
    await b.shot('2-b-video-incoming')

    // Б отвечает голосом: видит А, а сам не показан
    await b.click('call-accept')
    const watching = await b.waitVideo(seesPeer)
    const videoB = await b.waitPanel((p) => large(p) && talking(p))
    const dark = await a.waitPanel((p) => large(p) && talking(p))
    const unseen = await a.waitVideo((v) => !v.peer && !v.own && v.corner)
    await a.shot('2-a-video-peer-off')
    report.check('Б ответил голосом: видит А крупно, камера Б не включалась', seesPeer(watching) && large(videoB) && watching.opened === 0 && !watching.corner, picture(watching))
    report.check('у А вместо картинки Б сказано, что его камера выключена, своя — в углу', large(dark) && unseen.corner && (await a.has('call-picture-off')), picture(unseen))
    report.check('видео сжато в H.264', /H264/i.test(watching.codec), watching.codec)
    const limits = [(await a.video()).rate, (await b.video()).rate]
    report.check('предел скорости видео задан у обоих: иначе без видеокарты картинка осталась бы маленькой', limits.every((value) => value === 2500000), limits.join(' и ') + ' бит/с')
    const loudBoth = [await a.sound(), await b.sound()]
    const videoRates = [await rate(a), await rate(b)]
    report.check('звук идёт в обе стороны и такими же короткими кусками, как без видео', loudBoth.every(heard) && videoRates.every((value) => value > 85 && value < 115), videoRates.join(' и ') + ' пакетов в секунду')
    const shotVideo = await b.shot('2-b-video-watching')
    report.check('снимок окна с видео не пустой', shotVideo.colors > 8)

    // Б включает камеру посреди разговора
    const linesBefore = (await b.leftovers()).calls
    await b.click('call-camera')
    const mutual = await a.waitVideo(seesPeer)
    const mutualB = await b.waitVideo((v) => v.peer && v.corner && v.live.length === 1)
    report.check('Б включил камеру: теперь оба видят друг друга', seesPeer(mutual) && mutual.corner && mutualB.corner && (await b.leftovers()).calls === linesBefore, 'А: ' + picture(mutual) + '; Б: ' + picture(mutualB))
    await a.shot('2-a-video-both')

    // Переписка под видео: не видна и прочитанной не становится
    await a.click('call-collapse')
    const small = await a.waitPanel((p) => p !== null && !p.large)
    report.check('А свернул видео: оно маленькое, на плашке, переписка видна', small !== null && !small.large && (await a.has('call-small-video')) && (await chatShown(a)) && (await flow(a)) > 30, brief(small))
    await a.shot('2-a-video-small')
    await a.send('пишу под видео')
    const behind = await waitChat(b, profileA.address, (c) => c.unread === 1, 15000)
    report.check('сообщение пришло, а у Б на месте переписки видео: оно считается непрочитанным', behind !== null && behind.unread === 1 && large(await b.panel()), behind ? 'непрочитанных ' + behind.unread : '')
    await b.clickSel(chatItem(profileA.address))
    const back = await b.waitPanel((p) => p !== null && !p.large)
    const readNow = await waitChat(b, profileA.address, (c) => c.unread === 0, 10000)
    report.check('Б нажал на чат в списке: видео ушло на плашку, сообщение прочитано', back !== null && !back.large && readNow !== null && readNow.unread === 0 && (await b.waitMessage('пишу под видео')) !== null)
    await a.click('call-expand')
    report.check('А снова открыл видео крупно', large(await a.waitPanel(large)))

    // Камеры. Настоящих здесь нет: у браузера три подставных. Вторая изображает датчик глубины, такие кадры WebRTC
    // не пересылает ни у кого, поэтому выбираем третью
    await a.click('call-settings-button')
    const cameras = await a.eval(`[...${q('call-camera-choice')}.options].map((option) => ({ id: option.value, name: option.textContent }))`)
    const before = await a.video()
    await a.shot('2-a-video-settings')
    const otherCamera = cameras[2] || { id: '', name: '' }
    await a.choose('call-camera-choice', otherCamera.id)
    const switched = await a.waitVideo((v) => v.live.length === 1 && v.live[0] === otherCamera.name)
    report.check('А выбрал другую камеру из трёх: прежняя выключена, Б видит картинку дальше', cameras.length === 3 && switched.live.join() === otherCamera.name && otherCamera.name !== before.live[0] && (await flow(b)) > 30, picture(switched))
    await a.eval(`(() => { window.callSpy.denyCamera = 'NotReadableError'; return true })()`)
    await a.choose('call-camera-choice', cameras.find((option) => option.name === before.live[0]).id)
    const keptCamera = await a.waitPanel((p) => p !== null && p.error !== '', 8000)
    await a.eval(`(() => { window.callSpy.denyCamera = null; return true })()`)
    const stayedCamera = await a.video()
    report.check('новая камера занята: осталась прежняя, окно объясняет', keptCamera !== null && /Осталась прежняя камера/.test(keptCamera.error) && stayedCamera.live.join() === otherCamera.name && (await flow(b)) > 30, brief(keptCamera))

    await a.eval(`(() => { for (const track of window.callSpy.cams.flatMap((stream) => stream.getTracks())) if (track.readyState === 'live') track.dispatchEvent(new Event('ended')); return true })()`)
    const lostCamera = await a.waitPanel((p) => p !== null && /Камера отключилась/.test(p.error), 8000)
    const blind = await b.waitVideo((v) => !v.peer)
    report.check('камеру А вынули: окно говорит об этом, другая сама не включилась, у Б картинки нет, разговор идёт', lostCamera !== null && /Камера отключилась/.test(lostCamera.error) && (await a.video()).live.length === 0 && !blind.peer && talking(await b.panel()), brief(lostCamera))

    // Обе камеры выключены: остаётся голосовая плашка. Включит один — у другого переписку видео не закрывает
    await b.click('call-camera')
    const voiceA = await a.waitPanel((p) => p !== null && !p.large)
    const bothOff = [await a.waitVideo((v) => !v.peer && v.live.length === 0), await b.waitVideo((v) => v.live.length === 0)]
    report.check('Б выключил камеру: она отпущена, разговор голосом, переписка на месте', voiceA !== null && !voiceA.large && talking(voiceA) && bothOff.every((v) => v.live.length === 0 && !v.peer) && (await chatShown(a)), brief(voiceA))
    const [soundGap, gapFrom] = [await b.sound(), Date.now()]
    await b.click('call-camera')
    const largeB = await b.waitPanel(large)
    const asideA = await a.waitVideo((v) => v.peer && v.width > 0)
    const panelAside = await a.panel()
    report.check('Б включил снова: у него видео крупно, у А — маленьким на плашке, переписку не закрывает', large(largeB) && asideA.peer && panelAside !== null && !panelAside.large && (await chatShown(a)), picture(asideA))
    await b.click('call-camera')
    await b.waitVideo((v) => v.live.length === 0)
    await b.click('call-camera')
    await b.waitVideo((v) => v.live.length === 1)
    await sleep(2000)
    const gapRate = Math.round((((await b.sound()).packets - soundGap.packets) * 1000) / (Date.now() - gapFrom))
    report.check('пока камеру Б включали и выключали, звук не прерывался', gapRate > 85 && gapRate < 115 && heard(await a.sound()), gapRate + ' пакетов в секунду')

    await b.click('call-end')
    const videoOver = await a.waitPanel(over('hangup'), 10000)
    await b.waitPanel(over('hangup'), 10000)
    const offA = await a.leftovers()
    const offB = await b.leftovers()
    report.check('трубку положили: камеры и микрофоны выключены, соединения закрыты', over('hangup')(videoOver) && offA.mics + offB.mics + offA.cams + offB.cams + offA.lines + offB.lines === 0, JSON.stringify([offA, offB]))
    await a.waitPanel(noPanel, 8000)
    await b.waitPanel(noPanel, 8000)

    // Ответ с видео
    await b.click('video-call-button')
    await a.waitPanel((p) => p !== null && p.stage === 'incoming')
    await a.click('call-accept-video')
    const face = [await a.waitVideo((v) => seesPeer(v) && v.corner), await b.waitVideo((v) => seesPeer(v) && v.corner)]
    report.check('А ответил с видео: оба видят друг друга сразу', face.every((v) => seesPeer(v) && v.corner) && large(await a.panel()) && large(await b.panel()), face.map(picture).join('; '))
    report.check('у А в новом звонке сразу выбранная раньше камера', face[0].live.join() === otherCamera.name, face[0].live.join())
    await a.click('call-end')
    await a.waitPanel(noPanel, 10000)
    await b.waitPanel(noPanel, 10000)

    // Камеры нет
    const denyCamera = (app, name) => app.eval(`(() => { window.callSpy.denyCamera = ${JSON.stringify(name)}; return true })()`)
    await denyCamera(a, 'NotFoundError')
    await a.click('video-call-button')
    const noCamera = await a.waitPanel((p) => p !== null && p.error !== '', 10000)
    await sleep(1000)
    report.check('камеры нет: окно говорит об этом, собеседника не беспокоит, микрофон выключен', noCamera !== null && /Камера не найдена/.test(noCamera.error) && (await b.panel()) === null && (await a.leftovers()).mics === 0, brief(noCamera))
    await a.shot('2-a-video-no-camera')
    await a.click('call-close')
    await denyCamera(a, null)
    await denyCamera(b, 'NotReadableError')
    await a.click('video-call-button')
    await b.waitPanel((p) => p !== null && p.stage === 'incoming')
    await b.click('call-accept-video')
    const busyCamera = await b.waitPanel((p) => p !== null && p.error !== '', 10000)
    await b.click('call-accept')
    const anyway = await b.waitPanel((p) => large(p) && talking(p))
    report.check('камера Б занята: окно объясняет, звонок ещё идёт, и можно ответить голосом', busyCamera !== null && busyCamera.stage === 'incoming' && /занята/.test(busyCamera.error) && large(anyway) && anyway.error === '', brief(busyCamera))
    await denyCamera(b, null)
    await stop(b)
    report.check('Б закрыл приложение: камера А выключилась', over('hangup')(await a.waitPanel(over('hangup'), 8000)) && (await a.leftovers()).cams === 0)
    await a.waitPanel(noPanel, 8000)

    // Экран и уведомления главный процесс странице не даёт: спрашиваем мимо окна звонка
    const ask = (code) => a.eval(`${code}.then((got) => { if (got.getTracks) for (const track of got.getTracks()) track.stop(); return 'дали' }, (err) => err.name)`)
    const screen = [
      await ask(`window.callSpy.real({ video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: 'screen:0:0' } } })`),
      await ask(`navigator.mediaDevices.getDisplayMedia({ video: true })`)
    ]
    const notices = await a.eval(`Notification.requestPermission()`)
    report.check('без выбора в окне Kot странице не разрешено снимать экран, и уведомлений тоже нет', screen.every((answer) => answer === 'NotAllowedError') && notices === 'denied', [...screen, notices].join(', '))
    await stop(a)

    // ---------------------------------------------------------------
    report.step('8е3. Показ экрана')
    // Настоящий экран здесь не снимается: вместо экранов и окон главный процесс даёт скрытые окна с картинкой,
    // у каждого свой цвет фона (electron/screen.js). По цвету видно, что именно дошло собеседнику
    a = launch('a')
    b = launch('b')
    await Promise.all([a.ready, b.ready])
    await a.eval(SPY)
    await b.eval(SPY)
    await a.clickSel(chatItem(profileB.address))
    await b.clickSel(chatItem(profileA.address))
    const SOURCE = '[data-testid="screen-source"]'
    const colorOf = (app) =>
      app.eval(`(() => {
        const el = ${q('call-picture')}
        if (!el || el.videoWidth === 0) return 'нет картинки'
        const canvas = document.createElement('canvas')
        canvas.width = 32
        canvas.height = 18
        const g = canvas.getContext('2d')
        g.drawImage(el, 0, 0, 32, 18)
        const [r, gr, bl] = g.getImageData(2, 2, 1, 1).data
        return bl > r + 60 && bl > gr + 40 ? 'синий' : gr > r + 40 && gr > bl + 40 ? 'зелёный' : 'rgb(' + [r, gr, bl].join(',') + ')'
      })()`)
    const waitColor = async (app, color, timeout = 15000) => {
      const started = Date.now()
      let last = ''
      while (Date.now() - started < timeout) {
        last = await colorOf(app)
        if (last === color) return last
        await sleep(200)
      }
      return last
    }
    // Что уходит собеседнику на место видео и что об этом написано в окне
    const sharing = (app) =>
      app.eval(`(() => {
        const line = window.callSpy.lines[window.callSpy.lines.length - 1]
        const place = line && line.connectionState !== 'closed' ? line.getTransceivers().find((one) => one.receiver.track.kind === 'video') : null
        const track = place ? place.sender.track : null
        const screens = window.callSpy.screens.flatMap((stream) => stream.getTracks()).filter((one) => one.readyState === 'live')
        return {
          screens: screens.length,
          sending: track === null ? 'ничего' : screens.includes(track) ? 'экран' : 'камеру',
          hint: track === null ? '' : track.contentHint,
          scale: place ? (place.sender.getParameters().encodings[0] || {}).scaleResolutionDownBy || 1 : 0,
          width: track === null ? 0 : track.getSettings().width || 0,
          text: (${q('call-sharing')} || {}).textContent || '',
          note: !!${q('call-screen-note')}
        }
      })()`)
    const shareText = (v) => 'шлёт ' + v.sending + ', показов ' + v.screens + (v.text ? ', «' + v.text + '»' : '') + (v.note ? ', «Собеседник показывает экран»' : '')
    const pick = async (kind) => {
      await a.click('call-screen')
      await a.waitFor(`[...document.querySelectorAll('${SOURCE} img')].filter((img) => img.complete && img.naturalWidth > 0).length === 2`, 'список экранов и окон')
      await a.clickSel(`${SOURCE}[data-kind="${kind}"]`)
    }

    await a.click('call-button')
    await b.waitPanel((p) => p !== null && p.stage === 'incoming')
    report.check('пока собеседник не ответил, показать экран нельзя: кнопки нет', !(await a.has('call-screen')))
    await b.click('call-accept')
    await a.waitPanel(talking)
    await b.waitPanel(talking)
    await a.click('call-screen')
    await a.waitFor(`[...document.querySelectorAll('${SOURCE} img')].filter((img) => img.complete && img.naturalWidth > 0).length === 2`, 'список экранов и окон')
    const sources = await a.eval(`[...document.querySelectorAll('${SOURCE}')].map((el) => ({ kind: el.dataset.kind, name: el.textContent }))`)
    report.check(
      'А нажал «Показать экран»: можно выбрать весь экран или окно, у каждого картинка-превью',
      sources.length === 2 && sources[0].kind === 'screen' && sources[0].name === 'Весь экран' && sources[1].kind === 'window' && sources[1].name === 'Окно для проверки',
      sources.map(({ kind, name }) => kind + ' «' + name + '»').join(', ')
    )
    // Окно выбора с картинками скрытое окно дорисовывает не сразу: без паузы на снимок попадал прежний кадр
    await a.eval(`Promise.all([...document.querySelectorAll('${SOURCE} img')].map((img) => img.decode()))`)
    await sleep(1000)
    await a.shot('2-a-screen-picker')
    const [screenGap, screenFrom] = [await b.sound(), Date.now()]
    await a.clickSel(`${SOURCE}[data-kind="window"]`)
    // Первая ступень — 960 точек от того, что снято. Размер снимка Chromium меняет сам, и окно сверяет
    // уменьшение с ним раз в секунду: ждём, пока они сойдутся. До роста есть не меньше трёх секунд
    const startWidth = (v) => (v.sending === 'экран' && v.scale > 0 ? Math.round(v.width / v.scale) : 0)
    let firstScale = await sharing(a)
    for (const started = Date.now(); startWidth(firstScale) !== 960 && Date.now() - started < 10000; firstScale = await sharing(a)) await sleep(100)
    const seenWindow = await b.waitVideo((v) => v.peer && v.frames > 10 && v.width > 0)
    const windowColor = await waitColor(b, 'синий')
    const [sharingA, watchingB] = [await sharing(a), await sharing(b)]
    const panelB = await b.panel()
    report.check(
      'А показывает окно: Б видит именно его, на плашке, с надписью «Собеседник показывает экран»; переписка у Б на месте',
      seenWindow.peer && windowColor === 'синий' && watchingB.note && panelB !== null && !panelB.large && (await chatShown(b)),
      windowColor + '; ' + shareText(watchingB)
    )
    report.check(
      'у А написано, что он показывает, сам он остался на плашке, камера не включалась',
      sharingA.text === 'Вы показываете: Окно для проверки' && sharingA.sending === 'экран' && !(await a.panel()).large && (await a.video()).live.length === 0,
      shareText(sharingA)
    )
    const grownScale = await a.waitFor(`(() => { const line = window.callSpy.lines[window.callSpy.lines.length - 1]; const place = line.getTransceivers().find((one) => one.receiver.track.kind === 'video'); const by = (place.sender.getParameters().encodings[0] || {}).scaleResolutionDownBy || 1; return by === 1 && 'да' })()`, 'полный размер', 20000).catch(() => 'нет')
    report.check(
      'экран начинается с картинки шириной 960 точек и вырастает до полной, когда канал позволяет; сжатие с подсказкой «мелкие детали»',
      startWidth(firstScale) === 960 && firstScale.scale > 1 && grownScale === 'да' && sharingA.hint === 'detail',
      'снято ' + firstScale.width + ' точек, сначала уменьшено в ' + firstScale.scale.toFixed(2) + ' раза, полный размер: ' + grownScale
    )
    await a.shot('2-a-screen-sharing')
    await b.shot('2-b-screen-small')

    await b.click('call-expand')
    await b.waitPanel(large)
    const largeColor = await waitColor(b, 'синий')
    const largeNote = (await sharing(b)).note
    report.check('Б открыл показ крупно: картинка на месте переписки, надпись на месте', largeNote && largeColor === 'синий', largeColor + (largeNote ? ', надпись есть' : ', надписи нет'))
    await b.click('call-fullscreen')
    const fullOn = await b.waitFor(`document.fullscreenElement === ${q('call-stage')} && ${q('call-fullscreen')}.getAttribute('aria-pressed') === 'true'`, 'во весь экран', 5000).catch(() => false)
    await b.shot('2-b-screen-full')
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    const fullOff = await b.waitFor(`document.fullscreenElement === null && ${q('call-fullscreen')}.getAttribute('aria-pressed') === 'false'`, 'обратно в окно', 5000).catch(() => false)
    report.check('Б открыл показ во весь экран и вернулся клавишей Esc', fullOn === true && fullOff === true, 'во весь экран: ' + (fullOn === true ? 'да' : 'нет') + ', обратно: ' + (fullOff === true ? 'да' : 'нет'))

    // Камера и экран по очереди
    await a.click('call-camera')
    await b.waitFor(`!${q('call-screen-note')}`, 'надпись о показе ушла')
    const cameraA = await sharing(a)
    const seenCamera = await b.waitVideo((v) => v.peer && v.width > 0)
    report.check(
      'А включил камеру: показ экрана кончился, Б видит камеру А, надписи о показе нет',
      cameraA.sending === 'камеру' && cameraA.screens === 0 && (await a.video()).live.length === 1 && seenCamera.peer && !(await sharing(b)).note,
      shareText(cameraA)
    )
    await pick('screen')
    // Подставная камера тоже зелёная: по одному цвету смену не увидеть
    await b.waitFor(`!!${q('call-screen-note')}`, 'надпись о показе вернулась').catch(() => {})
    const screenColor = await waitColor(b, 'зелёный')
    const screenA = await sharing(a)
    report.check(
      'А снова показывает, теперь весь экран: камера выключилась, Б видит экран',
      screenColor === 'зелёный' && screenA.sending === 'экран' && screenA.text === 'Вы показываете: Весь экран' && (await a.video()).live.length === 0 && (await sharing(b)).note,
      screenColor + '; ' + shareText(screenA)
    )
    await sleep(2000)
    const screenRate = Math.round((((await b.sound()).packets - screenGap.packets) * 1000) / (Date.now() - screenFrom))
    report.check('пока А начинал показ, переходил на камеру и обратно, звук не прерывался', screenRate > 85 && screenRate < 115 && heard(await a.sound()), screenRate + ' пакетов в секунду')

    await a.click('call-screen')
    await b.waitFor(`!${q('call-screen-note')}`, 'надпись о показе ушла')
    const stoppedA = await sharing(a)
    report.check('А нажал «Остановить показ экрана»: съёмка выключена, у Б картинки нет', stoppedA.screens === 0 && stoppedA.sending === 'ничего' && !(await b.waitVideo((v) => !v.peer)).peer, shareText(stoppedA))

    // Показываемое окно закрыли
    await pick('window')
    await waitColor(b, 'синий')
    await a.eval(`(() => { for (const track of window.callSpy.screens.flatMap((stream) => stream.getTracks())) if (track.readyState === 'live') track.dispatchEvent(new Event('ended')); return true })()`)
    const closedWindow = await a.waitPanel((p) => p !== null && /Показ экрана закончился/.test(p.error), 8000)
    const afterClosed = await b.waitVideo((v) => !v.peer)
    report.check('окно, которое показывал А, закрыли: показ кончился, окно говорит об этом, разговор идёт', closedWindow !== null && (await sharing(a)).screens === 0 && !afterClosed.peer && talking(await b.panel()), brief(closedWindow))

    // Снимать экран странице можно только сразу после выбора человека и только один раз
    const askScreen = `navigator.mediaDevices.getDisplayMedia({ video: true }).then((got) => { for (const track of got.getTracks()) track.stop(); return 'дали' }, (err) => err.name)`
    const unasked = await a.eval(askScreen)
    const once = await a.eval(`(async () => {
      await window.bridge.screen('sources')
      const chosen = await window.bridge.screen('choose', { id: 'test:screen' })
      return [chosen.ok, await ${askScreen}, await ${askScreen}].join(', ')
    })()`)
    report.check('без выбора в окне Kot снять экран странице нельзя, а выбор действует один раз', unasked === 'NotAllowedError' && once === 'true, дали, NotAllowedError', unasked + '; ' + once)
    const foreign = await a.eval(`window.bridge.screen('choose', { id: 'screen:0:0' }).then((reply) => (reply.ok ? 'выбрано' : reply.error))`)
    report.check('выбрать можно только то, что было в списке', /уже нет/.test(foreign), foreign)

    await a.click('call-end')
    await a.waitPanel(noPanel, 10000)
    await b.waitPanel(noPanel, 10000)
    const outside = await a.eval(`window.bridge.screen('sources').then((reply) => (reply.ok ? 'дали' : reply.error))`)
    const [shareOffA, shareOffB] = [await a.leftovers(), await b.leftovers()]
    report.check('звонок окончен: показ, камеры и микрофоны выключены, а список экранов вне звонка не даётся', /только во время звонка/.test(outside) && shareOffA.screens + shareOffA.cams + shareOffA.mics + shareOffB.screens + shareOffB.cams + shareOffB.mics === 0, outside + '; ' + JSON.stringify([shareOffA, shareOffB]))
    await stop(a)
    await stop(b)

    // ---------------------------------------------------------------
    report.step('8ж. Код-пароль и блокировка')
    const CODE = 'кот 2580'
    const dialogError = `(${q('dialog-error')} || {}).textContent`
    const bodyText = 'document.body.innerText'
    const ctrlL = `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', key: 'д', ctrlKey: true, bubbles: true, cancelable: true }))`
    const secretFile = path.join(DATA, 'app-selftest-a', 'identity.secret')
    // Меню значка в трее: что в нём, пока Kot открыт, заперт и пока идёт звонок
    const trayMenu = async (press) => (await a.command({ cmd: 'tray', press })).menu.join('; ')
    const WHOLE = 'Открыть Kot; —; Состояние «Не беспокоить»; Заблокировать; —; Выйти'
    const SHUT = 'Открыть Kot; —; Выйти'
    a = launch('a', ['--tray'])
    b = launch('b')
    await Promise.all([a.ready, b.ready])
    await a.clickSel(chatItem(profileB.address))
    await b.clickSel(chatItem(profileA.address))
    await a.openMenu()
    report.check('без кода кнопки «Заблокировать» нет', (await a.has('settings-button')) && !(await a.has('lock-button')))
    await a.menu('passcode-button')
    await a.type('passcode-new', '123')
    await a.type('passcode-repeat', '123')
    await a.click('passcode-submit')
    const tooShort = await a.waitFor(dialogError, 'отказ на короткий код')
    report.check('короткий код окно не принимает', /не меньше 4/.test(tooShort), tooShort)
    await a.type('passcode-new', CODE)
    await a.type('passcode-repeat', CODE + '1')
    await a.click('passcode-submit')
    const different = await a.waitFor(`/не совпали/.test(${dialogError}) && ${dialogError}`, 'отказ на разные коды')
    report.check('коды не совпали: окно говорит об этом', true, different)
    await a.type('passcode-repeat', CODE)
    const plainSecret = fs.readFileSync(secretFile)
    await a.click('passcode-submit')
    await a.waitFor(`!!${q('passcode-on')}`, 'код включён')
    report.check('код включён, файл секрета переписан', !fs.readFileSync(secretFile).equals(plainSecret))
    report.check('сам блокируется через час без человека', (await a.eval(`${q('auto-lock')}.value`)) === String(60 * 60 * 1000))
    await a.shot('2-a-passcode')
    await a.click('dialog-close')

    await a.click('lock-button')
    report.check('«Заблокировать» закрывает окно: остался только ввод кода', (await a.waitLocked()) && !(await a.has('app')))
    const lockedText = await a.eval(bodyText)
    report.check('на экране блокировки нет ни имён, ни сообщений', !lockedText.includes('Привет') && !/Борис|Алиса/.test(lockedText), lockedText.replace(/\s+/g, ' '))
    await a.shot('2-a-locked')
    const blocked = await a.eval(`Promise.all(['profile', 'chats.list', 'call.state'].map((m) => window.bridge.request(m))).then((all) => all.every((r) => !r.ok) && all[0].error)`)
    report.check('главный процесс не отвечает на запросы в обход окна', blocked === 'Приложение заблокировано', String(blocked))
    const noUpdate = await a.eval(`Promise.all([window.bridge.update('state'), window.bridge.update('restart')]).then(([state, restart]) => state.result.state + ' / ' + (restart.ok ? 'перезапуск' : restart.error))`)
    report.check('приложение, запущенное из проекта, обновлений не ищет и перезапустить себя не даёт', noUpdate === 'none / Сейчас это действие недоступно', noUpdate)
    const sneaky = await a.eval(`window.bridge.lock('remove', { current: '${CODE}' }).then((r) => r.ok ? 'убрал' : r.error)`)
    report.check('убрать код с экрана блокировки нельзя', sneaky === 'Приложение заблокировано', sneaky)

    await a.eval(`window.seen = []; window.bridge.onEvent((message) => window.seen.push(message.event)); true`)
    await b.send('Пишу, пока А заблокирован')
    const whileLocked = await b.waitMessage('Пишу, пока А заблокирован', { fixed: true }, 40000)
    report.check('ядро под замком работает: сообщение доходит, у Б стоит ✓✓', whileLocked !== null)
    report.check('событий о нём заблокированное окно не получает', (await a.eval('window.seen.join()')) === '', await a.eval('window.seen.join()'))
    // Замок не показывает ничего: о новом говорит уведомление, но без имени и текста
    const banners = async (fits) => {
      for (let i = 0; i < 60; i++) {
        const all = await a.command({ cmd: 'banners' })
        if (fits(all)) return all
        await sleep(250)
      }
      return null
    }
    const wordless = await banners((all) => all.length === 1)
    report.check('под замком уведомление о нём есть, а кто и что написал, не сказано', wordless !== null && wordless[0].title === 'Kot' && !/Пишу|Борис/.test(wordless[0].body), JSON.stringify(wordless))

    await b.click('call-button')
    const ringing = await a.waitFor(`${q('lock')}.dataset.ring === 'ringing' && ${q('lock-ring')}.textContent`, 'звонок под замком').catch(() => '')
    const ringText = await a.eval(bodyText)
    report.check('звонок виден и под замком, а кто звонит — нет', /Вам звонят/.test(ringing) && !/Борис|Алиса/.test(ringText) && !ringText.includes(profileB.address.slice(0, 6)), ringing)
    await a.shot('2-a-locked-ring')
    const lockedSound = await a.eval(`document.documentElement.dataset.soundLast || ''`)
    report.check('под замком звучит выбранная мелодия звонка', lockedSound === 'call:melody', lockedSound)
    await b.click('call-end')
    const missedRing = await a.waitFor(`${q('lock')}.dataset.ring === 'missed' && ${q('lock-ring')}.textContent`, 'пропущенный звонок').catch(() => '')
    report.check('звонок отменили: на экране блокировки пропущенный', /пропущенный/.test(missedRing), missedRing)

    const wrongs = [await a.unlock('кот 2581'), await a.unlock('Кот 2580'), await a.unlock('    ')]
    report.check('неверный код не подходит, регистр важен', wrongs.every((text) => text === 'Неверный код-пароль'), wrongs.join(' | '))
    const paused = await a.unlock(CODE)
    report.check('после трёх ошибок надо ждать, даже с верным кодом', /Подождите \d+ с/.test(paused || ''), String(paused))
    await sleep(10500)
    report.check('верный код открывает приложение', (await a.unlock(CODE)) === null)
    report.check('код набрали — уведомление без слов ушло', (await banners((all) => all.every((one) => one.title !== 'Kot'))) !== null)
    const missedPanel = await a.waitPanel(over('missed'), 10000)
    report.check('после разблокировки видно, чей звонок пропущен', over('missed')(missedPanel) && missedPanel.title !== '', brief(missedPanel))
    await a.click('call-close').catch(() => {})
    await a.clickSel(chatItem(profileB.address))
    report.check('сообщение, пришедшее под замком, в ленте', (await a.waitMessage('Пишу, пока А заблокирован')) !== null)

    // Звонок блокировкой не обрывается
    await a.click('call-button')
    await a.waitPanel((p) => p !== null && p.stage === 'ringing')
    const afterRestart = await a.eval(`(${q('call-mic')} || { selectedOptions: [{}] }).selectedOptions[0].textContent`)
    report.check('выбор микрофона пережил перезапуск', afterRestart === SECOND, String(afterRestart))
    await a.eval(ctrlL)
    const busyNotice = await a.waitFor(`(${q('lock-notice')} || {}).textContent`, 'отказ во время звонка').catch(() => '')
    const heldOpen = !(await a.idle(5 * 60 * 60)) && (await a.has('call-panel'))
    report.check('во время звонка приложение не блокируется ни клавишами, ни само', /завершите звонок/.test(busyNotice) && heldOpen, busyNotice)
    const trayBusy = await trayMenu()
    report.check('и из трея: «Заблокировать» не нажать', trayBusy === WHOLE.replace('Заблокировать', 'Заблокировать ×'), trayBusy)
    await a.click('call-end')
    await a.waitPanel(noPanel, 8000)
    await b.waitPanel((p) => p === null || p.stage === 'ended', 8000)

    report.check('59 минут никого нет: ещё открыто', (await a.idle(59 * 60)) === false)
    report.check('час никого нет: заблокировалось само', (await a.idle(60 * 60)) === true && (await a.waitLocked()))
    await a.unlock(CODE)
    report.check('код ввели сразу после этого: снова само не закрывается', (await a.idle()) === false)
    report.check('компьютер спал два часа: заблокировалось, хотя человек уже вернулся', (await a.idle(3, 2 * 60 * 60)) === true && (await a.waitLocked()))
    await a.unlock(CODE)
    // Клавиши действуют с того мига, как окно узнало, что код включён: тогда же появляется и кнопка
    await a.waitFor(`!!${q('lock-button')}`, 'кнопка «Заблокировать»')
    const trayBefore = await trayMenu('lock')
    const trayShut = (await a.waitLocked()) && (await trayMenu())
    report.check('«Заблокировать» в трее закрывает Kot; у запертого там только «Открыть» и «Выйти»', trayBefore === WHOLE && trayShut === SHUT, trayBefore + ' → ' + trayShut)
    await a.unlock(CODE)
    await a.waitFor(`!!${q('lock-button')}`, 'кнопка «Заблокировать»')
    report.check('открыли — меню в трее снова полное', (await trayMenu()) === WHOLE)
    await a.eval(ctrlL)
    report.check('Ctrl+L блокирует и в русской раскладке', await a.waitLocked())
    await a.type('unlock-input', CODE.slice(0, -1))
    await sleep(1500)
    const tooSoon = (await a.has('unlock-error')) || (await a.has('app'))
    await a.type('unlock-input', CODE)
    const byItself = await a.waitFor(`!!${q('app')}`, 'приложение открылось само', 20000).catch(() => false)
    report.check('код набран целиком — Kot открывается без кнопки, а раньше его не проверяет', byItself === true && !tooSoon)

    await a.menu('passcode-button')
    await a.choose('auto-lock', 60 * 1000)
    await a.waitFor(`${q('auto-lock')}.value === '60000' && !${q('auto-lock')}.disabled`, 'срок изменён')
    await a.click('passcode-change')
    await a.type('passcode-current', 'не тот код')
    await a.type('passcode-new', '1234567')
    await a.type('passcode-repeat', '1234567')
    await a.click('passcode-submit')
    const wrongCurrent = await a.waitFor(dialogError, 'отказ на неверный нынешний код')
    report.check('сменить код без нынешнего нельзя', wrongCurrent === 'Неверный код-пароль', wrongCurrent)
    await a.type('passcode-current', CODE)
    await a.click('passcode-submit')
    await a.waitFor(`!!${q('passcode-on')}`, 'код сменён')
    await stop(a)

    a = launch('a', ['--tray'])
    const underLock = await a.ready
    report.check('после перезапуска приложение ждёт кода, ядро не запущено', underLock === null && a.stage === 'locked' && (await a.waitLocked()))
    report.check('и меню в трее короткое', (await trayMenu()) === SHUT)
    await b.send('А ещё не открыли')
    report.check('прежний код больше не подходит', (await a.unlock(CODE)) === 'Неверный код-пароль')
    const refusal = await a.unlock('1234567')
    const sameAddress = await a.address()
    report.check('новый код открывает, адрес тот же', refusal === null && sameAddress === profileA.address, refusal || sameAddress)
    await a.clickSel(chatItem(profileB.address))
    report.check('и связь есть: сообщение дошло после ввода кода', (await a.waitMessage('А ещё не открыли', {}, 60000)) !== null)
    report.check('срок автоблокировки запомнен: минута', (await a.idle(61)) === true && (await a.waitLocked()))
    await a.unlock('1234567')
    await a.idle()

    await a.menu('passcode-button')
    await a.click('passcode-remove')
    await a.type('passcode-current', '1234567')
    await a.click('passcode-submit')
    await a.waitFor(`!!${q('passcode-new')}`, 'код выключен')
    await a.click('dialog-close')
    await a.openMenu()
    const trayFree = await trayMenu()
    report.check('код выключен: блокировать больше нечем', !(await a.has('lock-button')) && (await a.idle(6 * 60 * 60)) === false && trayFree === WHOLE.replace('Заблокировать; ', ''), trayFree)
    await stop(a)
    a = launch('a')
    const openAgain = await a.ready
    report.check('после перезапуска кода не спрашивают', openAgain !== null && openAgain.address === profileA.address)

    // ---------------------------------------------------------------
    report.step('8з. Папка данных на диске и забытый код')
    // Вся папка экземпляра Б вместе с кэшем окна: он этими сообщениями обменивался и показывал их
    await stop(b)
    const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    const all = files(path.join(DATA, 'app-selftest-b'))
    const holding = (bytes) => all.filter((file) => fs.readFileSync(file).includes(bytes)).map((file) => path.basename(file))
    const leaks = ['Привет! Это А.', 'Пишу, пока А заблокирован', 'Алиса Кузнецова', 'encryptionKey', profileA.address].flatMap((text) =>
      [...holding(Buffer.from(text)), ...holding(Buffer.from(text, 'utf16le'))].map((file) => text + ' в ' + file)
    )
    report.check('в папке данных нет ни сообщений, ни имён, ни ключей', all.length > 20 && leaks.length === 0, 'файлов ' + all.length + (leaks.length > 0 ? ', ' + leaks.slice(0, 5).join('; ') : ''))

    await a.menu('passcode-button')
    await a.type('passcode-new', 'забуду')
    await a.type('passcode-repeat', 'забуду')
    await a.click('passcode-submit')
    await a.waitFor(`!!${q('passcode-on')}`, 'код включён снова')
    const tooEarly = await a.eval(`window.bridge.lock('erase').then((r) => (r.ok ? 'стёрто' : r.error))`)
    report.check('у открытого приложения стереть данные нельзя', tooEarly !== 'стёрто', tooEarly)
    await a.click('dialog-close')
    await a.click('lock-button')
    await a.waitLocked()
    await a.click('forgot')
    const warned = await a.text('forgot-text')
    report.check('«Забыли код?» объясняет, что пропадёт', /навсегда/.test(warned) && /другое устройство/.test(warned))
    await a.shot('2-a-forgot')
    await a.click('erase')
    report.check('первое нажатие только переспрашивает', (await a.has('erase-confirm')) && fs.existsSync(secretFile))
    await a.click('erase-confirm')
    const restarted = await a.waitFor(`(${q('setup')} || { dataset: {} }).dataset.stage === 'choose'`, 'первый запуск после стирания', 30000).catch(() => false)
    const leftFiles = fs.readdirSync(path.join(DATA, 'app-selftest-a')).sort()
    report.check('данные стёрты, приложение предлагает начать заново', restarted === true && !leftFiles.some((name) => name.startsWith('identity')), leftFiles.join(', '))
    await a.click('setup-create')
    await a.waitFor(`!!${q('app')}`, 'окно после стирания')
    const reborn = await a.address()
    report.check('новая личность создана, приложение работает', reborn !== profileA.address && (await a.chats()).length === 0, reborn)
    await stop(a)

    // Стирание оборвалось: секрет уже убран, данные ещё лежат
    fs.renameSync(secretFile, path.join(DATA, 'app-selftest-a', 'identity.erased'))
    a = launch('a')
    await a.ready
    // Язык стирание не трогает: личного в нём нет
    const finished = fs.readdirSync(path.join(DATA, 'app-selftest-a')).join(', ')
    report.check('оборванное стирание доводит до конца следующий запуск', a.stage === 'choose' && finished === 'electron, language.json', a.stage + ': ' + finished)
    await stop(a)

    // ---------------------------------------------------------------
    report.step('8з1. Система ключи не хранит (Linux без связки ключей): сначала код-пароль')
    const weak = ['--weak']
    const weakDir = path.join(DATA, 'app-selftest-w')
    const stageIs = (stage) => `(${q('setup')} || { dataset: {} }).dataset.stage === '${stage}'`
    const giveCode = async (app, code) => {
      await app.type('passcode-new', code)
      await app.type('passcode-repeat', code)
      await app.click('passcode-submit')
      await app.waitFor(stageIs('choose'), 'выбор после код-пароля')
    }
    let w = launch('w', weak)
    await w.ready
    await w.waitFor(stageIs('passcode'), 'просьба задать код')
    const whyCode = await w.text('first-passcode')
    report.check('прежде личности окно просит код-пароль и объясняет зачем', /нет связки ключей/.test(whyCode) && /восстановить нельзя/.test(whyCode) && !(await w.has('setup-create')))
    const shotFirst = await w.shot('2-w-first-passcode')
    report.check('снимок этого экрана не пустой', shotFirst.colors > 8, 'цветов ' + shotFirst.colors)
    const bypass = await w.eval(`Promise.all(['create', 'pair'].map((action) => window.bridge.setup(action))).then((all) => all.map((r) => (r.ok ? 'прошло' : r.error)).join(' | '))`)
    report.check('создать личность в обход окна без кода нельзя', bypass === 'Сначала задайте код-пароль | Сначала задайте код-пароль', bypass)
    await w.type('passcode-new', '12')
    await w.type('passcode-repeat', '12')
    await w.click('passcode-submit')
    const weakShort = await w.waitFor(dialogError, 'отказ на короткий код')
    report.check('короткий код не годится', /не меньше 4/.test(weakShort), weakShort)

    // Второе устройство: запрос показан, но на диске его нет — запереть нечем
    await giveCode(w, 'сова 11')
    await w.click('setup-pair')
    const weakRequest = await w.text('pair-request')
    report.check('запрос второго устройства показан, а на диск не записан', weakRequest.length === 53 && !fs.existsSync(path.join(weakDir, 'identity.pending')))
    await stop(w)
    w = launch('w', weak)
    await w.ready
    report.check('закрыли, не дождавшись ответа: начинают сначала, с код-пароля', await w.waitFor(stageIs('passcode'), 'снова код').catch(() => false))

    await giveCode(w, 'сова 22')
    await w.click('setup-create')
    const weakProfile = await w.booted
    await w.waitFor(`!!${q('app')}`, 'окно после создания')
    const weakSecret = path.join(weakDir, 'identity.secret')
    report.check('личность создана, её файл на диске', fs.existsSync(weakSecret) && weakProfile.address.length === 52)
    await w.menu('passcode-button')
    await w.waitFor(`!!${q('passcode-on')}`, 'раздел «Код-пароль»')
    const refusedOff = await w.eval(`window.bridge.lock('remove', { current: 'сова 22' }).then((r) => (r.ok ? 'убрал' : r.error))`)
    report.check('выключить код нельзя: кнопки нет, в обход окна тоже, и сказано почему', !(await w.has('passcode-remove')) && (await w.has('passcode-required')) && /нет связки ключей/.test(refusedOff), refusedOff)
    await w.shot('2-w-passcode-required')
    await stop(w)

    w = launch('w', weak)
    await w.ready
    report.check('после перезапуска приложение ждёт кода', w.stage === 'locked' && (await w.waitLocked()))
    report.check('чужой код не подходит', (await w.unlock('сова 11')) === 'Неверный код-пароль')
    report.check('свой открывает, адрес тот же', (await w.unlock('сова 22')) === null && (await w.address()) === weakProfile.address)
    await w.click('lock-button').catch(() => {})
    if (!(await w.waitLocked(3000))) {
      await w.openMenu()
      await w.click('lock-button')
      await w.waitLocked()
    }
    await w.click('forgot')
    await w.click('erase')
    await w.click('erase-confirm')
    report.check('после стирания снова сначала код', await w.waitFor(stageIs('passcode'), 'код после стирания').catch(() => false))

    // Подключаем его вторым устройством к Б: ответ пришёл, пока Kot открыт, и секрет сразу ложится запертым
    await giveCode(w, 'сова 33')
    await w.click('setup-pair')
    b = launch('b')
    await b.ready
    await b.menu('devices-button')
    await b.click('device-add')
    await b.type('attest-request', await w.text('pair-request'))
    await b.click('attest-submit')
    await w.type('pair-response', await b.text('attest-response'))
    await w.click('pair-submit')
    await w.waitFor(`!!${q('app')}`, 'второе устройство открылось', 60000)
    report.check('вторым устройством подключается так же, адрес общий', (await w.address()) === profileB.address)
    await stop(w)
    w = launch('w', weak)
    await w.ready
    report.check('и после перезапуска просит свой код', w.stage === 'locked' && (await w.unlock('сова 33')) === null)
    await stop(w)
    await stop(b)

    report.step('9. Окна')
    report.check('ошибок в окнах не было', errors.length === 0, errors.slice(0, 3).join(' | '))

    // ===============================================================
    // Проход 2: первое и второе устройство одного человека и собеседник
    const firstPassErrors = errors.length
    const silent = ['--silent-ms', String(SILENT_MS)]
    const dataOf = (name, file) => path.join(DATA, 'app-selftest-' + name, file)
    const stateIs = (state) => `(${q('chat-state')} || { dataset: {} }).dataset.state === '${state}'`

    report.step('10. Первое устройство и собеседник переписываются до подключения второго')
    let a1 = launch('a1', silent)
    let p = launch('p', silent)
    const profileA1 = await create(a1)
    const profileP = await create(p)
    await a1.menu('new-chat-button')
    await a1.type('new-chat-address', profileP.address)
    await a1.click('new-chat-submit')
    const invite2 = await a1.text('invite-text')
    await a1.click('dialog-close')
    await p.menu('join-button')
    await p.type('join-invite', invite2)
    await p.click('join-submit')
    await p.waitFor(stateIs('ready'), 'вход собеседника в чат', 60000)
    await a1.send('Первое: пишу до второго устройства')
    await p.waitMessage('Первое: пишу до второго устройства')
    await p.send('Собеседник: отвечаю до второго устройства')
    const before1 = await a1.waitMessage('Первое: пишу до второго устройства', { fixed: true })
    const before2 = await p.waitMessage('Собеседник: отвечаю до второго устройства', { fixed: true })
    report.check('переписка первого устройства с собеседником закреплена', before1 !== null && before2 !== null)
    const nameA1 = await a1.menuText('my-device')
    report.check('меню показывает имя этого устройства', nameA1.includes('selftest-a1'), nameA1)

    // Имена: первое устройство называет себя и подписывает собеседника
    await a1.menu('my-name-button')
    await a1.type('my-name-input', 'Анна')
    await a1.saveName()
    await a1.click('chat-info')
    await a1.type('contact-name-input', 'Пётр')
    await a1.click('contact-name-submit')
    await a1.waitFor(`!${q('dialog')}`, 'окно сведений закрыто', 10000).catch(() => false)
    const annaAtP = await p
      .waitFor(`(${sel(chatItem(profileA1.address))} || { dataset: {} }).dataset.title === 'Анна'`, 'имя первого устройства у собеседника', 30000)
      .catch(() => false)
    report.check('первое устройство назвало себя и подписало собеседника; собеседник видит имя', annaAtP === true)

    // ---------------------------------------------------------------
    report.step('11. Второе устройство: «Это моё второе устройство», обмен строками')
    let a2 = launch('a2', silent)
    const emptyProfile = await a2.ready
    const firstStage = await a2.waitFor(`(${q('setup')} || { dataset: {} }).dataset.stage`, 'экран первого запуска')
    report.check('на новом устройстве личности нет, окно предлагает выбор', emptyProfile === null && firstStage === 'choose', firstStage)
    await a2.click('setup-pair')
    const firstRequest = await a2.text('pair-request')
    report.check('новое устройство показало запрос из 53 знаков', firstRequest.length === 53, firstRequest)
    report.check(
      'до ответа на диске только заготовка устройства, личности нет',
      fs.existsSync(dataOf('a2', 'identity.pending')) && !fs.existsSync(dataOf('a2', 'identity.secret'))
    )

    // Приложение закрыли, не дождавшись ответа: после запуска оно ждёт дальше с тем же запросом
    await stop(a2)
    a2 = launch('a2', silent)
    await a2.ready
    const sameRequest = await a2.text('pair-request').catch(() => '')
    report.check('после перезапуска устройство ждёт ответа с тем же запросом', a2.stage === 'pairing' && sameRequest === firstRequest, a2.stage)

    // «Назад» возвращает к выбору; новая попытка — новый ключ устройства
    await a2.click('pair-cancel')
    const backToChoice = await a2.waitFor(`(${q('setup')} || { dataset: {} }).dataset.stage === 'choose'`, 'возврат к выбору').catch(() => false)
    report.check('«Назад» возвращает к выбору и убирает заготовку', backToChoice === true && !fs.existsSync(dataOf('a2', 'identity.pending')))
    await a2.click('setup-pair')
    const request = await a2.text('pair-request')
    report.check('новая попытка показывает другой запрос', request.length === 53 && request !== firstRequest)

    await a1.menu('devices-button')
    await a1.click('device-add')
    const warning = await a1.text('attest-warning').catch(() => '')
    report.check(
      'окно предупреждает: вставлять только запрос со своего экрана, показавшее его устройство получит все чаты',
      /сами видите/.test(warning) && /все ваши чаты/.test(warning),
      warning.slice(0, 60)
    )
    const shotAttest = await a1.shot('3-a1-attest')
    report.check('снимок окна с предупреждением не пустой', shotAttest.colors > 8, 'цветов ' + shotAttest.colors)
    await a1.type('attest-request', profileP.address)
    await a1.click('attest-submit')
    const notRequest = await a1.text('attest-error').catch(() => '')
    report.check('адрес вместо запроса первое устройство не принимает', notRequest.length > 0, notRequest)
    // Запрос первое устройство берёт с QR-кода нового (с 0.19.0). Не прочиталось — вставляет текстом
    const requestQr = await a2.qrImage('pair-request-qr')
    await a1.type('attest-request', '')
    const requestScanned = await a1.scanImage('attest-scan', requestQr.png)
    const requestRead = await a1.eval(`${q('attest-request')}.value`)
    report.check('QR-код запроса нового устройства читается на первом: запрос встаёт в поле', requestQr.text === request && requestScanned && requestRead === request, requestRead)
    if (requestRead !== request) await a1.type('attest-request', request)
    await a1.click('attest-submit')
    const response = await a1.text('attest-response')
    report.check('первое устройство выдало ответ', response.length > 500, response.length + ' знаков')

    // Не тот текст в поле ответа: устройство остаётся ждать, окно объясняет
    await a2.type('pair-response', request)
    await a2.click('pair-submit')
    const wrong = await a2.text('setup-error').catch(() => '')
    report.check('на неверный ответ окно отвечает ошибкой и ждёт дальше', wrong.length > 0 && !fs.existsSync(dataOf('a2', 'identity.secret')), wrong)

    // Ответ — самая длинная строка Kot, около 560 знаков: QR-код у него самый плотный
    const responseQr = await a1.qrImage('attest-response-qr')
    await a2.type('pair-response', '')
    const responseScanned = await a2.scanImage('pair-scan', responseQr.png)
    const responseRead = await a2.eval(`${q('pair-response')}.value`)
    report.check(
      'QR-код ответа (около 560 знаков) читается на новом устройстве: ответ встаёт в поле',
      responseQr.text === response && responseScanned && responseRead === response,
      responseQr.modules + ' клеток, прочитано ' + responseRead.length + ' знаков'
    )
    if (responseRead !== response) await a2.type('pair-response', response)
    const shotPairing = await a2.shot('3-a2-pairing')
    report.check('снимок экрана подключения не пустой', shotPairing.colors > 8, 'цветов ' + shotPairing.colors)
    // Первое устройство закрывают сразу после выдачи ответа: при проверке руками так чаще всего и бывает
    await stop(a1)
    await a2.click('pair-submit')
    const profileA2 = await a2.booted
    report.check('у второго устройства тот же адрес', profileA2.address === profileA1.address)
    report.check('ключ устройства у него свой', profileA2.device !== profileA1.device && profileA2.device === (await a2.eval(`window.bridge.request('profile').then((r) => r.result.device)`)))
    const addressA2 = await a2.address().catch(() => '')
    report.check('его профиль показывает этот адрес', addressA2 === profileA1.address)
    report.check(
      'заготовка убрана, секрет устройства записан',
      !fs.existsSync(dataOf('a2', 'identity.pending')) && fs.existsSync(dataOf('a2', 'identity.secret'))
    )

    // ---------------------------------------------------------------
    report.step('11а. Первое устройство закрыли сразу после ответа: второе объясняет, чего ждёт')
    const waitingNote = await a2.text('waiting-account').catch(() => '')
    const listedChats = await a2.eval(`(${q('chat-list')} || { dataset: {} }).dataset.count`)
    report.check(
      'чатов на втором устройстве нет, и окно объясняет почему: список придёт с другого своего устройства',
      /другого вашего устройства/.test(waitingNote) && listedChats === '0',
      waitingNote.slice(0, 70)
    )
    const shotWaitingAccount = await a2.shot('3-a2-waiting')
    report.check('снимок окна, ждущего первое устройство, не пустой', shotWaitingAccount.colors > 8, 'цветов ' + shotWaitingAccount.colors)
    await a2.menu('devices-button')
    const devicesNote = await a2.text('devices-waiting').catch(() => '')
    report.check(
      '«Мои устройства» тоже объясняют, а не показывают пустой список; подключать отсюда пока нельзя',
      devicesNote.length > 0 && (await a2.devices()).length === 0 && !(await a2.has('device-add')),
      devicesNote.slice(0, 70)
    )
    await a2.click('dialog-close')
    await sleep(3000)
    report.check('собеседник в сети, но помочь не может: объяснение на месте', await a2.has('waiting-account'))

    // Собеседник уходит из сети, первое устройство возвращается
    await stop(p)
    a1 = launch('a1', silent)
    await a1.ready
    const gotAccount = await a2.waitFor(`!${q('waiting-account')}`, 'объяснение снято', 60000).catch(() => false)
    report.check('первое устройство вернулось: объяснение пропало', gotAccount === true)

    // ---------------------------------------------------------------
    report.step('12. На втором устройстве тот же чат и прежняя переписка')
    const adoptedTitle = await a2
      .waitFor(`(${sel(chatItem(profileP.address))} || { dataset: {} }).dataset.title === 'Пётр'`, 'чат с подписью на втором устройстве', 60000)
      .catch(() => false)
    report.check('чат пришёл на второе устройство вместе с подписью собеседника', adoptedTitle === true)
    await a2.openMenu()
    const nameA2 = await a2.waitFor(`(${q('my-name')} || { dataset: {} }).dataset.name === 'Анна'`, 'своё имя на втором устройстве', 30000).catch(() => false)
    await a2.closeMenu()
    report.check('своё имя второе устройство узнало от первого', nameA2 === true)
    // В это окно пока «не смотрят»: иначе открытый чат стал бы прочитанным сам собой и проверять было бы нечего
    await a2.focus(false)
    await a2.clickSel(chatItem(profileP.address), 60000)
    const old1 = await a2.waitMessage('Первое: пишу до второго устройства', {}, 60000)
    const old2 = await a2.waitMessage('Собеседник: отвечаю до второго устройства', {}, 60000)
    const feedA2 = await a2.messages()
    report.check(
      'прежняя переписка видна в общем порядке базы',
      feedA2.map((m) => m.text).join('|') === 'Первое: пишу до второго устройства|Собеседник: отвечаю до второго устройства',
      feedA2.map((m) => m.text).join('  /  ')
    )
    report.check('сообщение первого устройства показано как своё, собеседника — как чужое', old1 !== null && old2 !== null && old1.mine && !old2.mine)
    report.check('это история: опоздавшей она не помечена', feedA2.length === 2 && feedA2.every((m) => m.history && !m.late))
    const unreadA2 = await a2
      .waitFor(
        `(() => { const el = ${sel(chatItem(profileP.address))}; return !!el && /отвечаю до второго/.test(el.querySelector('[data-testid="chat-preview"]').textContent) && el.dataset.unread })()`,
        'прежняя переписка в списке чатов',
        30000
      )
      .catch(() => null)
    report.check('и непрочитанной не считается, хотя в окно не смотрели: человек читал её на первом устройстве', unreadA2 === '0', String(unreadA2))
    await a2.focus(true)
    const readyA2 = await a2.waitFor(stateIs('ready'), 'вход второго устройства в чат', 60000).catch(() => false)
    report.check('второе устройство вошло в чат по справке', readyA2 === true)

    // ---------------------------------------------------------------
    report.step('12а. Собеседника нет в сети, первое устройство закрыли: вход второго не закреплён, работа не встаёт')
    await a1.menu('devices-button')
    const pendingJoin = await a1
      .waitFor(
        `(() => {
          const el = ${sel(OTHER)}
          const note = el && el.querySelector('[data-testid="device-joining"]')
          return !!note && el.dataset.account === 'active' && /в 0 из 1/.test(note.textContent) && note.textContent
        })()`,
        'вход второго устройства ждёт собеседника',
        60000
      )
      .catch(() => '')
    report.check(
      'пока собеседника нет в сети, вход второго устройства в чат не закреплён: окно пишет «Подключается»',
      /Подключается/.test(pendingJoin),
      pendingJoin.slice(0, 90)
    )
    // Голос за вход первое устройство отдаёт в течение секунды-двух после того, как его увидело
    await sleep(5000)
    await stop(a1)
    p = launch('p', silent)
    await p.ready
    await p.click('chat-item')
    await a2.send('Второе: первое закрыли раньше времени')
    const early = await p.waitMessage('Второе: первое закрыли раньше времени', {}, 60000)
    report.check('второе устройство пишет, собеседник получает: справку он проверил сам, без первого', early !== null && !early.mine)
    const earlyFixed = await a2.waitMessage('Второе: первое закрыли раньше времени', { fixed: true }, 60000)
    report.check('✓✓ появилось без первого устройства: голос за вход оно отдало до выключения, собеседник — после', earlyFixed !== null)
    await a2.menu('devices-button')
    const selfAccepted = await a2
      .waitFor(`(${sel('[data-testid="device-item"][data-current="true"]')} || { dataset: {} }).dataset.accepted === 'true'`, 'вход закреплён', 30000)
      .catch(() => false)
    report.check('и «Подключается» у второго устройства пропало, хотя первого в сети нет', selfAccepted === true)
    await a2.click('dialog-close')

    // ---------------------------------------------------------------
    report.step('12б. Первое устройство вернулось: «Мои устройства»')
    a1 = launch('a1', silent)
    await a1.ready
    await a1.menu('devices-button')
    const accepted = await a1.waitDevice((d) => d.accepted, 'второе устройство принято везде').catch(() => null)
    report.check('первое устройство видит второе принятым: в списке устройств и в чате', accepted !== null)
    const listA1 = await a1.devices()
    report.check(
      'в окне «Мои устройства» два устройства, своё помечено',
      listA1.length === 2 && listA1.filter((d) => d.current).length === 1 && listA1.find((d) => d.current).device === profileA1.device,
      listA1.map((d) => d.name + (d.current ? ' (это)' : '')).join('  /  ')
    )

    await a2.menu('devices-button')
    await a2.click('device-rename')
    await a2.type('device-rename-input', 'Ноутбук')
    await a2.click('device-rename-submit')
    const renamed = await a1.waitDevice((d) => d.name === 'Ноутбук', 'новое имя второго устройства').catch(() => null)
    report.check('второе устройство назвало себя, первое видит новое имя', renamed !== null && renamed.device === profileA2.device)
    await a2.click('dialog-close')
    const shotDevices = await a1.shot('3-a1-devices')
    report.check('снимок окна «Мои устройства» не пустой', shotDevices.colors > 8, 'цветов ' + shotDevices.colors)
    await a1.click('dialog-close')

    // ---------------------------------------------------------------
    report.step('13. Первое устройство выключено: второе работает само')
    await stop(a1)
    await a2.send('Второе: первое устройство выключено')
    const fromA2 = await p.waitMessage('Второе: первое устройство выключено')
    report.check('сообщение второго устройства дошло до собеседника', fromA2 !== null && !fromA2.mine)
    const fixedA2 = await a2.waitMessage('Второе: первое устройство выключено', { fixed: true })
    report.check('у него ✓✓: порядок закреплён без первого устройства', fixedA2 !== null)
    await p.send('Собеседник: вижу второе устройство')
    const replyA2 = await a2.waitMessage('Собеседник: вижу второе устройство')
    report.check('ответ собеседника пришёл на второе устройство', replyA2 !== null && !replyA2.mine && !replyA2.late)

    // ---------------------------------------------------------------
    report.step('14. Напоминание: первое устройство молчит дольше порога (' + SILENT_MS / 1000 + ' с вместо 14 дней)')
    const reminder = await a2
      .waitFor(`(${q('reminder')} || {}).textContent`, 'напоминание о молчащем устройстве', SILENT_MS + 30000)
      .catch(() => '')
    report.check('второе устройство напомнило о первом по имени', reminder.includes(nameA1), reminder)
    report.check('у собеседника с одним устройством напоминаний нет', !(await p.has('reminder')))
    await a2.click('reminder-open')
    const silentA1 = await a2.waitDevice((d) => d.silent, 'молчащее устройство в списке', 15000).catch(() => null)
    report.check(
      'напоминание ведёт в «Мои устройства»: устройство помечено молчащим, рядом «Отозвать»',
      silentA1 !== null && silentA1.device === profileA1.device && silentA1.canRevoke && silentA1.revoke === 'none'
    )
    const shotReminder = await a2.shot('4-a2-reminder')
    report.check('снимок с напоминанием не пустой', shotReminder.colors > 8, 'цветов ' + shotReminder.colors)
    await a2.click('dialog-close')

    // ---------------------------------------------------------------
    report.step('15. Первое устройство вернулось: напоминание снято, новый чат появляется на втором сам')
    a1 = launch('a1', silent)
    await a1.ready
    const cleared = await a2.waitFor(`!${q('reminder')}`, 'напоминание снято', 60000).catch(() => false)
    report.check('первое устройство вышло на связь, напоминание пропало', cleared === true)
    await a1.clickSel(chatItem(profileP.address))
    const caughtUp = await a1.waitMessage('Второе: первое устройство выключено', {}, 60000)
    report.check('первое устройство получило написанное без него, сообщение второго показано как своё', caughtUp !== null && caughtUp.mine)

    const stranger = encodeAddress(crypto.randomBytes(32))
    await a1.menu('new-chat-button')
    await a1.type('new-chat-address', stranger)
    await a1.click('new-chat-submit')
    await a1.text('invite-text')
    await a1.click('dialog-close')
    const adopted = await a2
      .waitFor(`(${sel(chatItem(stranger))} || { dataset: {} }).dataset.state === 'ready'`, 'новый чат на втором устройстве', 60000)
      .catch(() => false)
    report.check('чат, созданный на первом устройстве, сам появился на втором и готов к работе', adopted === true)
    const chatsA2 = await a2.eval(`document.querySelectorAll('[data-testid="chat-item"]').length`)
    report.check('на втором устройстве теперь два чата', chatsA2 === 2, String(chatsA2))

    // ---------------------------------------------------------------
    report.step('15а. Звонок человеку с двумя устройствами')
    for (const app of [a1, a2, p]) await app.eval(SPY)
    const rings = (panel) => panel !== null && panel.stage === 'incoming'
    const talks = (panel) => panel !== null && panel.line === 'talking'
    await p.click('call-button')
    const ring1 = await a1.waitPanel(rings)
    const ring2 = await a2.waitPanel(rings)
    report.check('звонят оба устройства, на обоих видно, кто звонит', rings(ring1) && rings(ring2) && ring1.title === 'Пётр' && ring2.title === 'Пётр')
    await a2.click('call-accept')
    const talkP = await p.waitPanel(talks)
    const talk2 = await a2.waitPanel(talks)
    report.check('ответили на втором: разговор идёт, первое замолчало без «пропущенного»', talks(talkP) && talks(talk2) && (await a1.waitPanel((panel) => panel === null, 5000)) === null)
    await sleep(2000)
    const soundP = await p.sound()
    const sound2 = await a2.sound()
    report.check('звук идёт в обе стороны', [soundP, sound2].every((sound) => sound !== null && sound.packets > 50 && sound.energy > 0), [soundP, sound2].map((sound) => (sound === null ? '—' : sound.packets)).join(' и ') + ' пакетов')
    report.check('первое устройство микрофон не включало', (await a1.leftovers()).calls === 0 && (await a1.leftovers()).mics === 0)
    await a2.click('call-end')
    await p.waitPanel((panel) => panel === null, 10000)
    await a2.waitPanel((panel) => panel === null, 10000)

    // ---------------------------------------------------------------
    report.step('16. Отзыв, когда собеседника нет в сети: ключи чатов меняются, отзыв ждёт собеседника')
    await stop(a2)
    await stop(p)
    await a1.menu('devices-button')
    await a1.clickSel(OTHER + ' [data-testid="device-revoke"]')
    report.check('через второе никого не подключали: вопроса о других устройствах нет', !(await a1.has('revoke-connected')))
    await a1.click('device-revoke-confirm')
    const waiting = await a1
      .waitDevice((d) => d.revoke === 'pending' && d.account === 'revoked' && d.chats.includes('revoked'), 'отзыв записан, ключи сменились')
      .catch(() => null)
    report.check(
      'в списке устройств отозвано сразу; чат, где собеседника ещё нет, закрыт; чат с собеседником ждёт его',
      waiting !== null && waiting.chats.join(',') === 'revoked,revoking',
      waiting === null ? '' : 'список: ' + waiting.account + '; чаты: ' + waiting.chats.join(', ')
    )
    report.check('отзыв показан как процесс: «ждёт смены ключа»', waiting !== null && /ждёт смены ключа/.test(waiting.status), waiting === null ? '' : waiting.revoke)
    report.check('окно говорит прямо: что собеседник напишет прежним ключом, устройство прочтёт', waiting !== null && /прежним ключом, и отозванное устройство такое сообщение прочтёт/.test(waiting.status))
    const shotWaiting = await a1.shot('5-a1-revoke-waiting')
    report.check('снимок окна с ожидающим отзывом не пустой', shotWaiting.colors > 8, 'цветов ' + shotWaiting.colors)
    await a1.click('dialog-close')

    await a1.clickSel(chatItem(profileP.address))
    const keyNotice = await a1.waitFor(`(${q('key-notice')} || {}).textContent`, 'пояснение о новом ключе', 15000).catch(() => '')
    report.check('в чате сказано, что собеседник нового ключа ещё не получил и какая ему нужна версия', /ещё не получил/.test(keyNotice) && /0\.5\.0/.test(keyNotice), keyNotice.slice(0, 80))
    const shotNotice = await a1.shot('5-a1-key-notice')
    report.check('снимок чата с пояснением не пустой', shotNotice.colors > 8, 'цветов ' + shotNotice.colors)
    await a1.send('Первое: уже под новым ключом')
    const oneTick = await a1.waitMessage('Первое: уже под новым ключом')
    report.check('писать можно сразу; пока собеседник ключа не получил, стоит одна ✓', oneTick !== null && !oneTick.fixed)

    p = launch('p', silent)
    await p.ready
    await p.click('chat-item')
    const underNew = await p.waitMessage('Первое: уже под новым ключом', {}, 60000)
    report.check('собеседник вернулся, сам получил новый ключ и сообщение', underNew !== null && !underNew.mine)
    const thenFixed = await a1.waitMessage('Первое: уже под новым ключом', { fixed: true }, 60000)
    const noticeGone = await a1.waitFor(`!${q('key-notice')}`, 'пояснение убрано', 15000).catch(() => false)
    report.check('у первого устройства ✓✓, пояснения больше нет', thenFixed !== null && noticeGone === true)
    await a1.menu('devices-button')
    const closed = await a1.waitDevice((d) => d.revoke === 'done', 'отзыв завершён', 30000).catch(() => null)
    report.check('отзыв завершён: «отозвано» во всех чатах', closed !== null && closed.chats.join(',') === 'revoked,revoked')
    await a1.click('dialog-close')

    // ---------------------------------------------------------------
    report.step('17. Отозванное устройство об отзыве ещё не знает и пишет')
    await stop(a1)
    await stop(p)
    a2 = launch('a2', silent)
    await a2.ready
    await a2.clickSel(chatItem(profileP.address))
    await a2.waitMessage('Собеседник: вижу второе устройство')
    report.check('пока оно ни с кем не встретилось, окно об отзыве не говорит', !(await a2.has('revoked-banner')))
    await a2.send('Второе: пишу, не зная об отзыве')
    const unaware = await a2.waitMessage('Второе: пишу, не зная об отзыве')
    report.check('у него самого сообщение в ленте есть, без ✓✓', unaware !== null && !unaware.fixed)

    p = launch('p', silent)
    await p.ready
    await p.click('chat-item')
    await p.waitMessage('Собеседник: вижу второе устройство')
    const banner = await a2.waitFor(`(${q('revoked-banner')} || {}).textContent`, 'окно говорит об отзыве', 60000).catch(() => '')
    report.check('встретив собеседника, устройство узнало об отзыве: окно говорит, что оно отозвано', /отозвано/.test(banner), banner.slice(0, 60))
    await sleep(3000)
    // База отзыв закрепить могла и не успеть: первое устройство закрыли сразу. Тогда запись в ней остаётся,
    // но остальные её не считают, и ✓✓ у неё быть не должно (test/chatkey.js, шаг 16)
    const leftover = (await a2.messages()).find((m) => m.text === 'Второе: пишу, не зная об отзыве')
    report.check('у него самого это сообщение пропало или стоит без ✓✓', leftover === undefined || !leftover.fixed, leftover === undefined ? 'пропало' : 'без ✓✓')
    const feedP = (await p.messages()).map((m) => m.text)
    report.check('у собеседника сообщение отозванного устройства не появилось', feedP.length > 0 && !feedP.includes('Второе: пишу, не зная об отзыве'), feedP.join('  /  '))
    const composerOff = await a2.waitFor(`(${q('composer-input')} || { getAttribute: () => null }).getAttribute('aria-disabled') === 'true'`, 'поле ввода выключено', 20000).catch(() => false)
    report.check('писать с него больше нельзя: поле ввода выключено', composerOff === true)
    const emojiOff = await a2.eval(`(${q('emoji-button')} || {}).disabled === true && !${q('emoji-panel')}`)
    report.check('и кнопка смайликов выключена вместе с ним', emojiOff === true)
    const pictureOff = await a2.eval(`(${q('picture-button')} || {}).disabled === true`)
    const refusedPicture = await a2.eval(
      `window.bridge.request('picture.send', { id: ${q('chat')}.dataset.chatId, data: 'iVBORw0KGgo=', mime: 'image/png', width: 1, height: 1, text: '' })`
    )
    report.check(
      'кнопка картинки выключена тоже, и ядро картинку с него не принимает',
      pictureOff === true && refusedPicture.ok === false && /отозвано/.test(refusedPicture.error),
      refusedPicture.error || ''
    )
    const callOff = await a2.eval(`(${q('call-button')} || {}).disabled === true`)
    const refusedCall = await a2.eval(`window.bridge.request('call.start', { id: ${q('chat')}.dataset.chatId })`)
    report.check('позвонить с него нельзя: кнопка выключена, ядро отказывает', callOff === true && refusedCall.ok === false && /отозвано/.test(refusedCall.error), refusedCall.error || '')
    const refused = await a2.eval(`window.bridge.request('msg.send', { id: ${q('chat')}.dataset.chatId, text: 'С отозванного устройства' })`)
    report.check('и ядро отказывает в отправке', refused.ok === false && /отозвано/.test(refused.error), refused.error || '')
    const refusedName = await a2.eval(`window.bridge.request('profile.rename', { name: 'Самозванец' })`)
    report.check('своё имя с него тоже не сменить', refusedName.ok === false && /отозвано/.test(refusedName.error), refusedName.error || '')
    const shotRevoked = await a2.shot('5-a2-revoked')
    report.check('снимок окна отозванного устройства не пустой', shotRevoked.colors > 8, 'цветов ' + shotRevoked.colors)

    // ---------------------------------------------------------------
    report.step('18. Первое устройство вернулось: отзыв так и стоит, чат работает')
    a1 = launch('a1', silent)
    await a1.ready
    await a1.menu('devices-button')
    const done = await a1.waitDevice((d) => d.revoke === 'done', 'отозвано везде', 90000).catch(() => null)
    report.check(
      'в окне «Мои устройства» стоит «отозвано»: в списке устройств и в обоих чатах',
      done !== null && done.account === 'revoked' && done.chats.join(',') === 'revoked,revoked',
      done === null ? JSON.stringify((await a1.devices()).find((d) => !d.current) || null) : ''
    )
    report.check('отозвать его второй раз окно не предлагает', done !== null && !done.canRevoke)
    const shotDone = await a1.shot('5-a1-revoked')
    report.check('снимок окна с завершённым отзывом не пустой', shotDone.colors > 8, 'цветов ' + shotDone.colors)
    await a1.click('dialog-close')
    await a1.clickSel(chatItem(profileP.address))
    await a1.send('Первое: второе устройство отозвано')
    const afterRevoke = await p.waitMessage('Первое: второе устройство отозвано', {}, 40000)
    const fixedAfter = await a1.waitMessage('Первое: второе устройство отозвано', { fixed: true }, 40000)
    report.check('чат после отзыва работает: сообщение первого устройства дошло и закреплено', afterRevoke !== null && fixedAfter !== null)
    const endP = (await p.messages()).map((m) => m.text)
    report.check('в ленте собеседника по-прежнему нет сообщений отозванного устройства', !endP.some((t) => t.includes('не зная об отзыве') || t.includes('С отозванного')))

    // ---------------------------------------------------------------
    report.step('18а. Отзываем устройство, через которое подключено ещё одно: список устройств меняет ключ')
    await stop(a2)
    // Подключает новое устройство через via теми же кнопками, что и человек
    const addDevice = async (name, via) => {
      const added = launch(name, silent)
      await added.ready
      await added.click('setup-pair')
      const ask = await added.text('pair-request')
      await via.menu('devices-button')
      await via.click('device-add')
      await via.type('attest-request', ask)
      await via.click('attest-submit')
      const answer = await via.text('attest-response')
      await via.click('dialog-close')
      await added.type('pair-response', answer)
      await added.click('pair-submit')
      const profile = await added.booted
      await added.waitFor(`document.querySelectorAll('[data-testid="chat-item"]').length === 2`, 'чаты на устройстве ' + name, 60000)
      return { app: added, key: profile.device }
    }
    const card = (key) => `[data-testid="device-item"][data-device="${key}"]`
    const third = await addDevice('a3', a1)
    const fourth = await addDevice('a4', third.app)
    await a1.menu('devices-button')
    const bothIn = await a1
      .waitFor(`[${[third, fourth].map((d) => JSON.stringify(card(d.key))).join(', ')}].every((one) => (document.querySelector(one) || { dataset: {} }).dataset.accepted === 'true')`, 'третье и четвёртое приняты', 60000)
      .catch(() => false)
    report.check('третье подключено через первое, четвёртое через третье; оба приняты', bothIn === true)

    await a1.clickSel(card(third.key) + ' [data-testid="device-revoke"]')
    const asked = await a1.eval(`[...document.querySelectorAll('[data-testid="revoke-own"]')].map((el) => ({ text: el.textContent, on: el.getAttribute('aria-checked') }))`)
    const confirmText = () => a1.eval(`${q('device-revoke-confirm')}.textContent`)
    const unmarked = await confirmText()
    report.check(
      'окно спрашивает о четвёртом и само его своим не считает',
      asked.length === 1 && asked[0].text.includes(fourth.key.slice(0, 8)) && asked[0].on === 'false' && unmarked === 'Отозвать 2 устройства',
      asked.map((one) => one.text).join(' / ') + '; кнопка: ' + unmarked
    )
    await a1.click('revoke-own')
    const marked = await confirmText()
    report.check('отмеченное остаётся: отзывается только третье', marked === 'Отозвать', marked)
    const shotOwn = await a1.shot('5-a1-revoke-own')
    report.check('снимок окна с вопросом не пустой', shotOwn.colors > 8, 'цветов ' + shotOwn.colors)
    await a1.click('device-revoke-confirm')
    const fourthIn = await a1
      .waitFor(`${sel(card(third.key))}.dataset.account === 'revoked' && ${sel(card(fourth.key))}.dataset.account === 'active'`, 'третье отозвано, четвёртое получило новый ключ', 60000)
      .catch(() => false)
    report.check('третье отозвано, четвёртое получило новый ключ и принято', fourthIn === true)
    await a1.click('dialog-close')

    const told = await third.app.waitFor(`(${q('revoked-banner')} || {}).textContent`, 'третье узнало об отзыве', 60000).catch(() => '')
    report.check('третье устройство узнало, что отозвано', /отозвано/.test(told), told.slice(0, 60))
    const later = encodeAddress(crypto.randomBytes(32))
    await a1.menu('new-chat-button')
    await a1.type('new-chat-address', later)
    await a1.click('new-chat-submit')
    await a1.text('invite-text')
    await a1.click('dialog-close')
    const onFourth = await fourth.app.waitFor(`!!${sel(chatItem(later))}`, 'новый чат на четвёртом', 60000).catch(() => false)
    report.check('чат, созданный после отзыва, появился на четвёртом', onFourth === true)
    await sleep(3000)
    report.check('а на отозванном третьем его нет', !(await third.app.eval(`!!${sel(chatItem(later))}`)))

    await stop(a1)
    await stop(third.app)
    await stop(fourth.app)
    await stop(p)

    report.step('19. Окна второго прохода')
    const secondPassErrors = errors.slice(firstPassErrors)
    report.check('ошибок в окнах не было', secondPassErrors.length === 0, secondPassErrors.slice(0, 3).join(' | '))

    if (!onlyMain) {
      await runGroup(groupPass)
      await runGroup(groupChatPass)
      await runGroup(roomPass)
      await runGroup(savedPass)
      await runGroup(guestsPass)
      await runGroup(linksPass)
      await runGroup(languagePass)
      await runGroup(newYearPass)
      await runGroup(attachPass)
    }
    report.note('снимки окон: ' + SHOTS)
  } catch (err) {
    fail(err)
  }
  await finish()
}

main().catch((err) => {
  console.error('\nСамопроверка упала:', err)
  process.exit(2)
})
