// Kot на телефоне без окна: то, чем на компьютере занят главный процесс Electron (electron/main.js). Хранит личность,
// закрывает приложение код-паролем, держит ядро и решает, что из этого видно окну.
//
// Ядро здесь же, в том же потоке Bare, поэтому запрос к нему — обычный вызов. Окно (React Native) и всё, что умеет
// только система, — по другую сторону связи:
//   окно      спрашивает: info, setup, lock, secret, update, request, files — как window.bridge на компьютере
//   система   сама сообщает, видно ли окно, а по просьбе шифрует файлы, кладёт текст в буфер обмена и показывает
//             уведомления
const { createApi } = require('../worker/api')
const { Lock } = require('../electron/lock')
const { Secrets } = require('../electron/secrets')
const { Session } = require('../electron/session')
const { Toasts } = require('../electron/toasts')
const { Files } = require('./files')
const { Notices } = require('./notices')
const { createStore } = require('./secretfile')

// Обновления по сети на телефоне ещё не сделаны
const NO_NEWS = { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 }

class Host {
  // dir         папка данных приложения
  // cache       папка временных файлов: система может очистить её сама
  // version     версия приложения
  // deviceName  имя устройства по умолчанию
  // ask         (что, параметры) — просьба к системе, отвечает обещанием
  // emit        (сообщение) — событие окну { event, data }
  // bootstrap, lateTolerance, silentAfter, leadAfter — для проверок, как у worker/main.js
  constructor({ dir, cache, version, deviceName, ask, emit, log = console.log, bootstrap = null, lateTolerance, silentAfter, leadAfter }) {
    this.version = version
    this.deviceName = deviceName
    this.emit = emit
    this.log = log
    this.options = { bootstrap, lateTolerance }
    this.bootOptions = { silentAfter, leadAfter }

    this.core = null
    this.callStage = null
    // С какого времени окна не видно; null — человек в нём
    this.hiddenAt = Date.now()

    const call = (method, params = {}) => this.call(method, params)
    const store = createStore(ask)
    const path = (name) => dir + '/' + name
    this.lock = new Lock({
      file: path('identity.secret'),
      store,
      call,
      // За телефоном «никого нет», когда Kot не на экране: пока он на экране, экран гаснет сам
      idle: () => (this.hiddenAt === null ? 0 : (Date.now() - this.hiddenAt) / 1000),
      busy: () => this.calling(),
      onidle: () => this.gate.turn(() => this.gate.lockNow())
    })
    this.files = new Files({ dir: cache, ask, call })
    this.secrets = new Secrets({
      lock: this.lock,
      call,
      clipboard: {
        readText: () => ask('clipboard.read', {}),
        clear: () => ask('clipboard.clear', {}).catch(() => {}),
        write: (text) => ask('clipboard.write', { text, secret: true })
      },
      onchange: (state) => this.toWindow({ event: 'secrets', data: state })
    })
    this.gate = new Session({
      dir,
      store,
      lock: this.lock,
      secrets: this.secrets,
      call,
      log,
      boot: (secret) => this.boot(secret),
      stop: () => this.core.close(),
      restart: () => this.startCore(),
      busy: () => this.calling(),
      onlock: () => {
        this.toasts.cover()
        this.files.clear()
        this.later(this.notices.clear())
        this.emit({ event: 'locked', data: null })
      },
      onerase: () => {
        this.callStage = null
        this.toasts.clear()
        this.files.clear()
        this.later(this.notices.reset())
      }
    })
    const locked = () => this.lock.locked
    this.notices = new Notices({
      list: () => call('chats.list'),
      ask,
      hidden: () => this.hiddenAt !== null,
      locked,
      quiet: async () => (await call('profile')).state === 'dnd',
      onerror: (err) => log('уведомления: ' + err.message)
    })
    // Напоминания чата «Сохранённые». Кнопок у них на телефоне пока нет: «Готово» и «Отложить» — в самом Kot
    let toast = 0
    this.toasts = new Toasts({
      create: ({ title, body }) => {
        const tag = 'reminder-' + ++toast
        return {
          on: () => {},
          show: () => this.later(ask('notice.show', { tag, chat: '', title, text: body, count: 0 })),
          close: () => this.later(ask('notice.hide', { tag }))
        }
      },
      call,
      locked,
      open: () => {},
      onerror: (err) => log('напоминание: ' + err.message)
    })
  }

  // Просьба к системе, ответа которой никто не ждёт: отказ идёт в журнал
  later(promise) {
    promise.catch((err) => this.log('система отказала: ' + err.message))
  }

  calling() {
    return this.callStage !== null && this.callStage !== 'ended'
  }

  // Закрытому окну из событий ядра достаётся только одно: ядро остановилось
  toWindow(message) {
    if (!this.lock.locked || message.event === 'fatal') this.emit(message)
  }

  startCore() {
    this.core = createApi({ storage: this.gate.coreDir, ...this.options, emit: (event, data = null) => this.onEvent({ event, data }) })
  }

  onEvent(message) {
    const { event, data } = message
    if (event === 'warning') this.log('предупреждение ядра: ' + data.text)
    if (event === 'call') {
      this.callStage = data.stage
      const ring = this.gate.onCall(data)
      if (ring !== undefined) this.emit({ event: 'ring', data: { ring } })
    }
    if (event === 'chats') this.notices.soon()
    if (event === 'reminders') this.toasts.update(data.due)
    this.toWindow(message)
  }

  async call(method, params) {
    const { api } = this.core
    if (!Object.hasOwn(api, method)) throw new Error('Неизвестная команда: ' + method)
    const result = await api[method](params)
    return result === undefined ? null : result
  }

  async boot(secret) {
    const since = Date.now()
    const profile = await this.call('boot', { secret, deviceName: this.deviceName, ...this.bootOptions, update: null })
    this.log('адрес ' + profile.address)
    this.notices.begin(since)
  }

  start() {
    const { gate } = this
    gate.started = (async () => {
      gate.recover()
      this.files.clear()
      this.startCore()
      await gate.open()
    })()
    gate.started.catch((err) => this.log('запуск не удался: ' + err.message))
    return gate.started
  }

  async close() {
    await this.secrets.wipe().catch(() => {})
    if (this.core !== null) await this.core.close()
  }

  // Окно показали или спрятали
  visible(on) {
    if (on) {
      // Сначала решаем, не пора ли было закрыться: прятали надолго
      this.lock.tick()
      this.hiddenAt = null
      this.lock.tick()
      this.files.tidy()
      this.later(this.notices.seen())
    } else if (this.hiddenAt === null) this.hiddenAt = Date.now()
  }

  // Вопрос окна. Ответ всегда { ok: true, result } или { ok: false, error }
  async window(channel, method, params) {
    const { gate } = this
    switch (channel) {
      case 'info':
        return { ok: true, result: { name: 'a', version: this.version } }
      case 'setup':
        return gate.setup(method, params)
      case 'lock':
        return gate.lockAction(method, params)
      case 'secret':
        return gate.secret(method, params)
      case 'update':
        return method === 'state' ? { ok: true, result: NO_NEWS } : { ok: false, error: 'Сейчас это действие недоступно' }
      case 'request':
        return gate.request(method, params, (name, sent) => (name === 'file.send' ? this.files.send(sent) : this.call(name, sent)))
      case 'files':
        return gate.withCore(() => this.files.action(method, params))
      default:
        return { ok: false, error: 'Неизвестная команда: ' + channel }
    }
  }
}

module.exports = { Host }
