// Личность и замок приложения: первый запуск, код-пароль, блокировка и стирание данных. Одно и то же на компьютере
// (electron/main.js) и на телефоне (phone/host.js): от Electron этот файл не зависит.
//
// Здесь же решается, что доходит до окна: пока приложение закрыто кодом или личности ещё нет, запросы окна
// к ядру отвергаются.
//
// Состояния (stage):
//   starting  идёт запуск
//   choose    личности нет, человек выбирает. Если связки ключей в системе нет, прежде задаёт код-пароль:
//             окно видит это как passcode
//   pairing   устройство ждёт ответа от первого
//   locked    личность есть, но ядро не запущено: нужен код-пароль
//   ready     ядро запущено
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const { WINDOW_METHODS } = require('./methods')
const { t } = require('../core/lang')

class Session {
  // dir       папка данных: в ней секрет, заготовка подключения и папка ядра core
  // store     чем читать и писать секретные файлы: { read, write }
  // lock      замок (lock.js)
  // secrets   пароли чата «Сохранённые» (secrets.js)
  // call      запрос к ядру
  // boot      запустить ядро с этим секретом
  // stop      остановить ядро перед стиранием
  // restart   запустить его заново после
  // busy      идёт ли звонок: с ним не закрываются
  // onlock    приложение закрыли кодом
  // onunlock  открыли
  // onerase   данные стёрты
  constructor({ dir, store, lock, secrets, call, boot, stop, restart, busy, onlock, onunlock, onerase, log }) {
    this.secretFile = path.join(dir, 'identity.secret')
    // Заготовка подключаемого устройства: его ключ есть, ответа от первого устройства ещё нет
    this.pendingFile = path.join(dir, 'identity.pending')
    // Секрет, который стирают вместе с данными. Пока файл есть, стирание не закончено
    this.erasedFile = path.join(dir, 'identity.erased')
    this.coreDir = path.join(dir, 'core')
    Object.assign(this, { store, lock, secrets, call, boot, stop, restart, busy, onlock, onunlock, onerase, log })

    this.stage = 'starting'
    this.started = null // обещание: запуск закончен
    this.opening = false // код набран верно, ядро по нему ещё поднимается
    // Что показать закрытому окну: ringing — звонят сейчас, missed — звонок пропущен, null — ничего. Кто звонит, оно не знает
    this.ring = null
    // Звонок, пропущенный при закрытом окне: покажем его, когда откроют
    this.missedCall = null

    // Связки ключей в системе нет (lock.js): код-пароль задают до того, как появится личность. Пока её нет, код
    // и заготовка подключения лежат только в памяти: на диске запереть их нечем. Закрыли Kot — начинают сначала
    this.firstPasscode = null
    this.openPairing = null

    this.queue = Promise.resolve()
  }

  // Прошлое стирание оборвалось посередине: закончить. Зовётся до того, как ядро откроет свою папку
  recover() {
    if (fs.existsSync(this.erasedFile)) this._finishErase()
  }

  // Если секрет уже есть, запускает ядро; если нет или он под код-паролем, ядро ждёт человека в окне
  async open() {
    if (this.lock.exists()) {
      const secret = await this.lock.load()
      if (secret === null) this.stage = 'locked'
      else await this._boot(secret)
      return
    }
    // Заготовку подключения запирала связка ключей, а её больше нет: прочесть заготовку нечем, начинают сначала
    if (this.lock.required) this._dropPairing()
    this.stage = fs.existsSync(this.pendingFile) ? 'pairing' : 'choose'
  }

  async _boot(secret) {
    await this.boot(secret)
    this.stage = 'ready'
  }

  // ---------------------------------------------------------------- запросы окна

  // Первый запуск, код-пароль и пароли меняют одно и то же, поэтому действия идут по одному: двойное нажатие
  // не создаст две личности. Ответ всегда объект { ok, … }: так текст ошибки доходит до окна без обёрток
  turn(action) {
    const run = this.queue.then(action)
    this.queue = run.catch(() => {})
    return run.then(
      (result) => ({ ok: true, result }),
      (err) => ({ ok: false, error: err.message })
    )
  }

  setup(action, payload) {
    return this.turn(() => this._setup(String(action), payload || {}))
  }

  lockAction(action, payload) {
    return this.turn(() => this._lockAction(String(action), payload || {}))
  }

  secret(action, payload) {
    return this.turn(async () => {
      await this.started
      this._open()
      return this.secrets.action(String(action), payload || {})
    })
  }

  // Запрос к ядру. send — как его послать: на компьютере файлам сначала подставляют путь (files.js)
  request(method, params, send = this.call) {
    return this.withCore(async () => {
      this.secrets.check(method, params || {})
      const result = await send(method, params || {})
      // Закрыли, пока ядро отвечало
      if (this.lock.locked) throw new Error(t('Приложение заблокировано'))
      if (method === 'call.state' && result === null && this.missedCall !== null) {
        const missed = this.missedCall
        this.missedCall = null
        return missed
      }
      return result
    }, method)
  }

  // То, для чего нужно открытое окно и работающее ядро
  async withCore(fn, method = null) {
    try {
      if (method !== null && !WINDOW_METHODS.has(method)) throw new Error(t('Неизвестная команда: {method}', { method }))
      await this.started
      if (this.lock.locked) throw new Error(t('Приложение заблокировано'))
      if (this.stage !== 'ready') throw new Error(t('На этом устройстве ещё нет личности'))
      return { ok: true, result: await fn() }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }

  _open() {
    if (this.stage !== 'ready' || this.lock.locked) throw new Error(t('Приложение заблокировано'))
  }

  // Звонок при закрытом окне. Отвечает, что теперь показать, или undefined, если окно открыто
  onCall(call) {
    if (!this.lock.locked) return undefined
    if (call.stage === 'ended' && call.reason === 'missed') this.missedCall = call
    this.ring = call.stage === 'incoming' ? 'ringing' : this.missedCall !== null ? 'missed' : null
    return this.ring
  }

  // ---------------------------------------------------------------- первый запуск

  // Что показать окну: выбор, ожидание ответа (вместе с запросом), ввод кода или обычную работу
  async state() {
    if (this.lock.locked) return { stage: 'locked', ring: this.ring, length: this.lock.length }
    if (this.stage === 'choose' && this.lock.required && this.firstPasscode === null) return { stage: 'passcode' }
    if (this.stage !== 'pairing') return { stage: this.stage }
    return { stage: this.stage, request: await this.call('pair.request', { pending: await this._readPairing() }) }
  }

  async _savePairing(text) {
    if (this.lock.required) this.openPairing = text
    else await this.store.write(this.pendingFile, text)
  }

  _readPairing() {
    return this.openPairing !== null ? this.openPairing : this.store.read(this.pendingFile)
  }

  _dropPairing() {
    this.openPairing = null
    fs.rmSync(this.pendingFile, { force: true })
  }

  // Личность появилась: её секрет ложится на диск, а с код-паролем — запертым
  async _keepSecret(secret) {
    await this.lock.save(secret, this.firstPasscode)
    this.firstPasscode = null
  }

  //   passcode задать код-пароль: спрашивается первым, если связки ключей в системе нет
  //   create   новая личность на этом устройстве
  //   pair     это второе устройство: создать его ключ и показать запрос
  //   finish   ответ первого устройства получен: собрать секрет и запустить ядро
  //   cancel   передумал подключать: вернуться к выбору
  async _setup(action, payload) {
    await this.started
    if (action === 'state') return this.state()
    const { stage, lock } = this
    if (stage === 'ready' || stage === 'locked') throw new Error(t('Личность на этом устройстве уже есть'))

    if (action === 'passcode' && stage === 'choose' && lock.required) {
      // Годится ли код, решает ядро: пробуем запереть им что-нибудь
      await this.call('secret.seal', { secret: 'Kot', passcode: String(payload.passcode || '') })
      this.firstPasscode = String(payload.passcode)
    } else if (stage === 'choose' && lock.required && this.firstPasscode === null) {
      throw new Error(t('Сначала задайте код-пароль'))
    } else if (action === 'create' && stage === 'choose') {
      const secret = await this.call('secret.create')
      await this._keepSecret(secret)
      this.log('создана новая личность')
      await this._boot(secret)
    } else if (action === 'pair' && stage === 'choose') {
      const created = await this.call('pair.create')
      await this._savePairing(created.pending)
      this.stage = 'pairing'
    } else if (action === 'finish' && stage === 'pairing') {
      const secret = await this.call('pair.finish', { pending: await this._readPairing(), response: String(payload.response || '') })
      await this._keepSecret(secret)
      this._dropPairing()
      this.log('устройство подключено к существующей личности')
      await this._boot(secret)
    } else if (action === 'cancel' && stage === 'pairing') {
      this._dropPairing()
      this.stage = 'choose'
    } else {
      throw new Error(t('Сейчас это действие недоступно'))
    }
    return this.state()
  }

  // ---------------------------------------------------------------- код-пароль и блокировка

  // Закрыть окно: всё, что оно показывало и помнило, с него уходит (onlock)
  async lockNow() {
    if (!this.lock.enabled || this.lock.locked || this.stage !== 'ready') return
    if (this.busy()) throw new Error(t('Сначала завершите звонок'))
    this.lock.locked = true
    this.secrets.close()
    this.ring = null
    this.missedCall = null
    this.log('заблокировано')
    await this.onlock()
  }

  async _unlock(passcode) {
    if (!this.lock.locked) return
    const secret = await this.lock.open(passcode)
    this.opening = true
    try {
      // Первый раз после запуска приложения: ядро ждало этого секрета
      if (this.stage === 'locked') await this._boot(secret)
      this.lock.locked = false
    } finally {
      this.opening = false
    }
    this.ring = null
    this.log('разблокировано')
    this.onunlock()
  }

  // Прятать ли то, что показывает система: заперт, и верного кода ещё не набрали
  get covered() {
    return this.lock.locked && !this.opening
  }

  // Код забыт: стереть с этого устройства личность и переписку. Сначала убирается секрет — без него
  // данные уже не прочесть, — потом сами данные. Оборвётся посередине — закончит следующий запуск
  async _erase() {
    if (!this.lock.locked) throw new Error(t('Стереть данные можно, только когда приложение заблокировано'))
    await this.stop()
    fs.renameSync(this.secretFile, this.erasedFile)
    this._finishErase()
    this.lock.reset()
    this.secrets.close()
    this.ring = null
    this.missedCall = null
    this.onerase()
    this.restart()
    this.firstPasscode = null
    this.stage = 'choose'
    this.log('личность и переписка стёрты с этого устройства')
  }

  _finishErase() {
    fs.writeFileSync(this.erasedFile, b4a.alloc(fs.statSync(this.erasedFile).size))
    fs.rmSync(this.coreDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    fs.rmSync(this.erasedFile, { force: true })
  }

  //   state      задан ли код и через сколько приложение закрывается само
  //   set        задать код; change — сменить; remove — убрать. Два последних требуют нынешний код
  //   autolock   через сколько закрываться без человека
  //   lock       закрыть сейчас
  //   unlock     открыть кодом; erase — код забыт, стереть данные. Отвечают тем же, что setup
  async _lockAction(action, payload) {
    const { lock } = this
    await this.started
    if (action === 'unlock') {
      await this._unlock(payload.passcode)
      return this.state()
    }
    if (action === 'erase') {
      await this._erase()
      return this.state()
    }
    this._open()
    if (action === 'set') await lock.set(payload.passcode)
    else if (action === 'change') await lock.change(payload.current, payload.passcode)
    else if (action === 'remove') {
      await lock.remove(payload.current)
      this.secrets.close()
    } else if (action === 'autolock') await lock.setAutoLock(payload.autoLock)
    else if (action === 'lock') await this.lockNow()
    else if (action !== 'state') throw new Error(t('Сейчас это действие недоступно'))
    return lock.settings()
  }
}

module.exports = { Session }
