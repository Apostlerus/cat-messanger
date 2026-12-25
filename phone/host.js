// Kot на телефоне без окна: то, чем на компьютере занят главный процесс Electron (electron/main.js). Хранит личность,
// закрывает приложение код-паролем, держит ядро и решает, что из этого видно окну.
//
// Ядро здесь же, в том же потоке Bare, поэтому запрос к нему — обычный вызов. Окно (React Native) и всё, что умеет
// только система, — по другую сторону связи:
//   окно      спрашивает: info, setup, lock, secret, update, request, files, links — как window.bridge на компьютере,
//             и call: звонок здесь ведёт не окно, а phone/calls.js
//   система   сама сообщает, видно ли окно, будит Kot ко времени напоминания и передаёт, какую кнопку нажали
//             в уведомлении, а по просьбе шифрует файлы, кладёт текст в буфер обмена и показывает уведомления
const { createApi } = require('../worker/api')
const { Lock } = require('../electron/lock')
const { Previews } = require('../electron/previews')
const { Secrets } = require('../electron/secrets')
const { Session } = require('../electron/session')
const { ACTIONS, Toasts } = require('../electron/toasts')
const { PhoneCalls } = require('./calls')
const { Files } = require('./files')
const { Notices } = require('../core/notices')
const { createStore } = require('./secretfile')
const { t } = require('../core/lang')

// Что ядро знает о новой версии Kot (core/apkupdates.js). У телефона к этому добавляется:
//   allow     Android просит сначала разрешить Kot ставить приложения
//   trouble   почему прошлая попытка поставить её не удалась
const NO_NEWS = { state: 'none', version: null, notes: '', shell: false, done: 0, total: 0 }
// Больше трёх кнопок Android под уведомлением не показывает. «Завтра утром» остаётся в самом Kot
const BUTTONS = ACTIONS.slice(0, 3)
// Система запускает Kot ради напоминания, и пока он поднимается, проходят секунды. Пропущенным оно от этого не становится
const REMIND_LATE = 60 * 1000
// Напоминанию пора, а Kot после запуска ещё не открывали кодом: о чём оно, прочесть нечем
const covered = () => ({ kind: 'reminder', tag: 'covered', title: t('Напоминание'), text: t('Откройте Kot, чтобы прочитать') })

class Host {
  // dir         папка данных приложения
  // cache       папка временных файлов: система может очистить её сама
  // version     версия приложения
  // deviceName  имя устройства по умолчанию
  // apk         файл, из которого мы запущены
  // update      откуда брать новые версии: { key, reserve, platform }, null — ниоткуда
  // ask         (что, параметры) — просьба к системе, отвечает обещанием
  // emit        (сообщение) — событие окну { event, data }
  // bootstrap, lateTolerance, silentAfter, leadAfter — для проверок, как у worker/main.js. callTimes — тоже (calls.js)
  constructor({ dir, cache, version, deviceName, apk = null, update = null, ask, emit, log = console.log, bootstrap = null, lateTolerance, silentAfter, leadAfter, callTimes }) {
    this.version = version
    this.deviceName = deviceName
    this.ask = ask
    this.emit = emit
    this.log = log
    this.options = {
      bootstrap,
      lateTolerance,
      remindLate: REMIND_LATE,
      updater: () => ({ metered: () => ask('update.metered', {}), fit: (path) => ask('update.fit', { path }) })
    }
    this.updateFrom = update === null ? null : { ...update, root: dir + '/update', version, apk }
    this.news = NO_NEWS
    // Человек ушёл в настройки Android разрешать установку: вернётся — продолжим
    this.allowing = false
    this.bootOptions = { silentAfter, leadAfter }

    this.core = null
    this.booting = false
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
    this.calls = new PhoneCalls({
      call,
      ask,
      tell: (state) => this.toWindow({ event: 'talk', data: state }),
      locked: () => this.lock.locked,
      front: () => this.hiddenAt === null,
      log,
      times: callTimes
    })
    this.files = new Files({ dir: cache, ask, call })
    // Страницы для превью ссылок загружает система (Web.kt)
    this.previews = new Previews({ web: { page: (url) => ask('web.page', { url }), picture: (url) => ask('web.picture', { url }) }, log })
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
        this.previews.clear()
        this.later(this.notices.clear())
        this.calls.onWindow()
        this.emit({ event: 'locked', data: null })
      },
      onunlock: () => this.later(this.notices.seen()),
      onerase: () => {
        this.calls.reset()
        this.news = NO_NEWS
        this.toasts.clear()
        this.files.clear()
        this.previews.clear()
        this.later(this.notices.reset())
        this.later(ask('notice.keep', { tags: [] }))
        this.later(ask('alarm.set', { at: null }))
      }
    })
    this.notices = new Notices({
      list: () => call('chats.list'),
      guests: async () => (await call('guests')).guests,
      ask,
      hidden: () => this.hiddenAt !== null,
      locked: () => this.gate.covered,
      silent: async () => (await call('profile')).state === 'dnd',
      onerror: (err) => log('уведомления: ' + err.message)
    })
    // Напоминания чата «Сохранённые». Имя уведомления — само напоминание, а не его номер: процесс могли убить
    // и запустить снова, а уведомление всё это время стоит на экране. Нажатия приходят через system
    this.reminders = new Set()
    this.due = []
    this.toasts = new Toasts({
      create: ({ title, body, actions = [] }, about) => {
        const tag = about === null ? 'many' : about.id + ':' + about.msg
        // at — время напоминания: по нему система узнаёт, что об этом уже звонили (Notices.kt)
        const at = Math.max(...this.due.map((one) => one.at))
        const notice = { kind: 'reminder', tag, title, text: body, actions: BUTTONS.slice(0, actions.length).map(({ text }) => text()), at, ...about }
        return {
          on: () => {},
          show: () => {
            this.reminders.add(tag)
            this.later(ask('notice.show', notice))
          },
          close: () => {
            this.reminders.delete(tag)
            this.later(ask('notice.hide', { kind: 'reminder', tag }))
          }
        }
      },
      call,
      // Код уже введён, а ядро только поднимается: прятать, о чём напоминание, не от кого
      locked: () => this.lock.locked && !this.booting,
      open: () => {},
      onerror: (err) => log('напоминание: ' + err.message)
    })
  }

  // Просьба к системе, ответа которой никто не ждёт: отказ идёт в журнал
  later(promise) {
    promise.catch((err) => this.log('система отказала: ' + err.message))
  }

  calling() {
    return this.calls.busy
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
      const ring = this.gate.onCall(data)
      if (ring !== undefined) this.emit({ event: 'ring', data: { ring } })
      return this.calls.onCall(data)
    }
    if (event === 'signal') return this.calls.onSignal(data)
    if (event === 'going') return this.calls.onGoing(data)
    if (event === 'chats' || event === 'guests') this.notices.soon()
    if (event === 'reminders') {
      this.due = data.due
      this.toasts.update(data.due)
    }
    if (event === 'update') {
      // Почему прошлая попытка не удалась, помним, пока речь о той же версии: файл в это время собирается заново
      const { version, trouble } = this.news
      this.news = trouble !== undefined && data.version === version ? { ...data, trouble } : data
      return this.toWindow({ event, data: this.news })
    }
    if (event === 'alarm') return this.later(this.ask('alarm.set', data))
    this.toWindow(message)
  }

  async call(method, params) {
    const { api } = this.core
    if (!Object.hasOwn(api, method)) throw new Error(t('Неизвестная команда: {method}', { method }))
    const result = await api[method](params)
    return result === undefined ? null : result
  }

  async boot(secret) {
    const since = Date.now()
    this.booting = true
    const profile = await this.call('boot', { secret, deviceName: this.deviceName, ...this.bootOptions, update: this.updateFrom }).finally(() => {
      this.booting = false
    })
    this.log('адрес ' + profile.address)
    this.notices.begin(since)
    this.calls.onGoing(await this.call('call.going'))
    // Уведомления прошлого запуска и память о них: остаются только те, чьё напоминание ещё ждёт
    this.later(this.ask('notice.keep', { tags: [...this.reminders] }))
  }

  start() {
    const { gate } = this
    gate.started = (async () => {
      gate.recover()
      this.files.clear()
      this.startCore()
      await gate.open()
      // Прошлый раз Kot закрыла система, а не человек: уведомления с текстом ещё на экране, а он уже заперт
      if (gate.stage === 'locked') this.later(this.notices.clear())
    })()
    gate.started.catch((err) => this.log('запуск не удался: ' + err.message))
    return gate.started
  }

  async close() {
    this.calls.close()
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
      if (this.allowing) this.later(this.allowed())
      // Обновление ждало Wi-Fi: может быть, он уже есть
      if (this.news.state === 'waiting') this.later(this.call('update.check', {}))
    } else if (this.hiddenAt === null) this.hiddenAt = Date.now()
    this.calls.onWindow()
  }

  // ---------------------------------------------------------------- новая версия Kot

  //   state    что известно о новой версии
  //   check    посмотреть, нет ли новой, прямо сейчас
  //   fetch    скачать, не дожидаясь Wi-Fi
  //   restart  поставить готовую: Android закроет Kot и заменит его. Сам Kot обновление не ставит никогда
  //   allow    открыть настройки Android, где Kot разрешают ставить приложения
  //   skip     пропустить версию; unskip — всё-таки взять пропущенную
  async updateAction(action) {
    const open = !this.lock.locked && this.gate.stage === 'ready'
    if (action === 'state') return open ? this.news : NO_NEWS
    const { state, version } = this.news
    if (open && action === 'check') await this.call('update.check', {})
    else if (open && action === 'fetch' && state === 'waiting') await this.call('update.fetch', {})
    else if (open && action === 'skip' && ['ready', 'waiting', 'manual', 'blocked'].includes(state)) await this.call('update.skip', { version })
    else if (open && action === 'unskip' && state === 'skipped') await this.call('update.skip', { version: null })
    else if (open && action === 'restart' && state === 'ready') await this.install()
    else if (open && action === 'allow' && state === 'ready') {
      await this.ask('update.allow', {})
      this.allowing = true
    } else throw new Error(t('Сейчас это действие недоступно'))
    return this.news
  }

  async install() {
    if (this.calling()) throw new Error(t('Сначала завершите звонок'))
    const { version } = this.news
    const path = await this.call('update.file', {})
    if (path === null) {
      await this.call('update.redo', {})
      throw new Error(t('Файл обновления пропал. Kot соберёт его ещё раз'))
    }
    if (!(await this.ask('update.allowed', {}))) return this.tellNews({ allow: true })
    this.tellNews()
    this.log('ставим версию ' + version)
    await this.ask('update.install', { path, version })
  }

  // Вернулись из настроек Android. Разрешили — ставим, нет — просьба остаётся на экране
  async allowed() {
    this.allowing = false
    if (!(await this.ask('update.allowed', {}))) return
    const { ok, error } = await this.gate.turn(() => this.updateAction('restart'))
    if (!ok) this.tellNews({ trouble: error })
  }

  // Android не поставил обновление
  async installFailed({ reason, message }) {
    if (this.news.state !== 'ready') return
    // Передумал сам человек: объяснять нечего
    if (reason === 'aborted') return this.tellNews()
    this.log('обновление не встало: ' + reason + ' ' + message)
    if (reason === 'invalid') await this.call('update.redo', {})
    const why = { storage: t('не хватает места'), invalid: t('файл обновления испорчен, Kot собрал его ещё раз'), blocked: t('установку запретила защита телефона') }[reason] || message || t('причину он не назвал')
    this.tellNews({ trouble: t('Android не поставил обновление: {why}', { why }) })
  }

  // allow и trouble живут до следующего нажатия или до следующей вести от ядра
  tellNews({ allow, trouble } = {}) {
    const { state, version, notes, notesEn, shell, done, total } = this.news
    this.news = { state, version, notes, ...(notesEn && { notesEn }), shell, done, total, ...(allow && { allow }), ...(trouble && { trouble }) }
    this.toWindow({ event: 'update', data: this.news })
  }

  // Что случилось в системе: пришло время напоминания (alarm), нажали кнопку в уведомлении о нём (button) или
  // не встало обновление (install). Процесса могло не быть, поэтому сначала дожидаемся запуска
  async system(method, params) {
    const { gate } = this
    await gate.started
    if (method === 'button') return gate.withCore(() => this.press(params))
    if (method === 'install') return gate.turn(() => this.installFailed(params))
    if (method !== 'alarm') return { ok: false, error: t('Неизвестная команда: {method}', { method }) }
    if (gate.stage === 'ready') await this.call('saved.reminders')
    else if (gate.stage === 'locked') await this.ask('notice.show', covered())
    return { ok: true, result: null }
  }

  async press({ id, msg, button }) {
    const action = BUTTONS[button]
    const pos = await this.call('feed.locate', { id, msg })
    if (action === undefined || pos === null) throw new Error(t('Этого напоминания уже нет'))
    await this.call(action.method, { id, pos, until: action.until })
    return null
  }

  // Весть о звонке: от соединений, камеры или кнопки в уведомлении (phone/calls.js)
  media(news) {
    this.calls.media(news)
  }

  // Вопрос окна. Ответ всегда { ok: true, result } или { ok: false, error }
  async window(channel, method, params) {
    const { gate } = this
    switch (channel) {
      case 'info':
        return { ok: true, result: { name: 'a', version: this.version } }
      case 'setup':
        return gate.setup(method, params)
      case 'lock': {
        const reply = await gate.lockAction(method, params)
        // Код ввели, пока звонит: теперь видно, кто
        this.calls.onWindow()
        return reply
      }
      case 'call':
        return gate.withCore(() => this.calls.action(method, params))
      case 'secret':
        return gate.secret(method, params)
      case 'update':
        return gate.turn(() => this.updateAction(String(method)))
      case 'request':
        return gate.request(method, params, (name, sent) => {
          if (name === 'file.send') return this.files.send(sent)
          if (name === 'picture.send' && sent.ticket !== undefined) return this.files.sendPicture(sent)
          return this.call(name, sent)
        })
      case 'files':
        return gate.withCore(() => this.files.action(method, params))
      // Открывает ссылку само окно: для этого ядро не нужно
      case 'links':
        return gate.withCore(() => {
          if (method !== 'preview') throw new Error(t('Неизвестная команда: {method}', { method }))
          return this.previews.find(String(params.url))
        })
      default:
        return { ok: false, error: t('Неизвестная команда: {channel}', { channel }) }
    }
  }
}

module.exports = { Host }
