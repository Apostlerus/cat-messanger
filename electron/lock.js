// Код-пароль и блокировка. Здесь решается, закрыто ли приложение, и хранится секрет личности;
// шифрует секрет кодом ядро (core/passcode.js), а поверх — защищённое хранилище системы (electron/secretfile.js,
// на телефоне phone/secretfile.js).
//
// Без кода в файле лежит сам секрет. С кодом — запись { locked, autoLock, sealed }: sealed открывается
// только кодом. Код и открытый секрет главный процесс не держит: каждый раз читает файл.
//
// В Linux без связки ключей хранилища системы нет, и код-пароль — единственный замок (required). Тогда его задают
// ещё до того, как появится личность, и убрать его нельзя, пока связки нет.
//
// Блокировка закрывает окно, а не ядро: сообщения доходят и при закрытом. Пока код не введён после запуска
// приложения, не работает и ядро: ключ его папки лежит в том же секрете.
const fs = require('fs')

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
// Через сколько без человека за компьютером закрываться самому; 0 — никогда
const AUTO_LOCK = [0, MINUTE, 5 * MINUTE, HOUR, 5 * HOUR]
const DEFAULT_AUTO_LOCK = HOUR
const TICK = 5000

// После стольких ошибок подряд надо ждать: 10 секунд, потом вдвое дольше, но не больше минуты
const FREE_TRIES = 3
const FIRST_PAUSE = 10000
const LONGEST_PAUSE = MINUTE

const parse = (text) => {
  const data = JSON.parse(text)
  return data && data.locked === 1 ? data : null
}

class Lock {
  // file    файл секрета
  // store   чем его читать и писать: { read, write, strong }
  // call    запрос к ядру: оно запечатывает и открывает секрет кодом
  // idle    сколько секунд за компьютером никого нет
  // busy    идёт ли то, что прерывать нельзя: звонок
  // onidle  человека давно нет, пора закрыться
  // strong  бережёт ли ключи система
  constructor({ file, store, call, idle, busy, onidle, strong = store.strong }) {
    this.file = file
    this.store = store
    this.call = call
    this.idle = idle
    this.busy = busy
    this.onidle = onidle
    this.strong = strong

    this.enabled = false // задан ли код
    this.autoLock = DEFAULT_AUTO_LOCK
    this.locked = false // закрыто ли сейчас
    this.required = false // без кода нельзя: хранилища системы нет

    this.failures = 0
    this.waitUntil = 0
    this.activeAt = Date.now() // когда за компьютером последний раз кто-то был
    this.timer = setInterval(() => this.tick(), TICK)
    this.timer.unref()
  }

  // Нужен ли код-пароль обязательно. Спрашиваем при запуске и перед тем, как его убрать
  async check() {
    this.required = !(await this.strong())
    return this.required
  }

  exists() {
    return fs.existsSync(this.file)
  }

  // Прочесть файл. Возвращает секрет или null, если он под кодом
  async load() {
    const text = await this.store.read(this.file)
    const data = parse(text)
    this.enabled = this.locked = data !== null
    if (data === null) return text
    this.autoLock = AUTO_LOCK.includes(data.autoLock) ? data.autoLock : DEFAULT_AUTO_LOCK
    return null
  }

  // Секрет только что созданной или подключённой личности. Кода у неё ещё нет, если без него можно
  save(secret, passcode = null) {
    return passcode === null ? this.store.write(this.file, secret) : this._seal(secret, passcode)
  }

  settings() {
    return { enabled: this.enabled, autoLock: this.autoLock, choices: AUTO_LOCK, required: this.required }
  }

  // Открыть кодом. Возвращает секрет; неверный код — отказ с объяснением
  async open(passcode) {
    const wait = Math.ceil((this.waitUntil - Date.now()) / 1000)
    if (wait > 0) throw new Error('Слишком много попыток. Подождите ' + wait + ' с')
    const { sealed } = parse(await this.store.read(this.file))
    const secret = await this.call('secret.unseal', { sealed, passcode: String(passcode || '') })
    if (secret === null) {
      this.failures++
      if (this.failures >= FREE_TRIES) {
        this.waitUntil = Date.now() + Math.min(LONGEST_PAUSE, FIRST_PAUSE * 2 ** (this.failures - FREE_TRIES))
      }
      throw new Error('Неверный код-пароль')
    }
    this.failures = 0
    this.waitUntil = 0
    // Код ввёл человек, значит, он здесь. Иначе следующий такт помнил бы прежний перерыв и закрыл бы снова
    this.activeAt = Date.now()
    return secret
  }

  async _seal(secret, passcode) {
    const sealed = await this.call('secret.seal', { secret, passcode: String(passcode || '') })
    await this._write(sealed)
    this.enabled = true
    this.activeAt = Date.now()
  }

  _write(sealed) {
    return this.store.write(this.file, JSON.stringify({ locked: 1, autoLock: this.autoLock, sealed }), { sealed: true })
  }

  async set(passcode) {
    if (this.enabled) throw new Error('Код-пароль уже задан')
    this.autoLock = DEFAULT_AUTO_LOCK
    await this._seal(await this.store.read(this.file), passcode)
  }

  async change(current, passcode) {
    if (!this.enabled) throw new Error('Код-пароль не задан')
    await this._seal(await this.open(current), passcode)
  }

  async remove(current) {
    if (!this.enabled) throw new Error('Код-пароль не задан')
    if (await this.check()) throw new Error('В системе нет связки ключей: без код-пароля ключ личности ничем не защищён')
    await this.save(await this.open(current))
    this.enabled = false
  }

  async setAutoLock(value) {
    if (!this.enabled) throw new Error('Код-пароль не задан')
    if (!AUTO_LOCK.includes(value)) throw new Error('Такого срока нет в списке')
    const { sealed } = parse(await this.store.read(this.file))
    this.autoLock = value
    this.activeAt = Date.now()
    await this._write(sealed)
  }

  // Данные стёрты: замка больше нет
  reset() {
    this.enabled = this.locked = false
    this.autoLock = DEFAULT_AUTO_LOCK
    this.failures = 0
    this.waitUntil = 0
  }

  // Долго ли за компьютером никого не было. Смотрим и на нынешний перерыв, и на только что оконченный:
  // после сна компьютера счётчик системы начинается заново, и первым это замечает именно второй
  tick() {
    const now = Date.now()
    if (!this.enabled || this.locked || this.busy()) {
      this.activeAt = now
      return
    }
    const before = this.activeAt
    this.activeAt = Math.max(before, now - this.idle() * 1000)
    const away = Math.max(now - this.activeAt, this.activeAt - before)
    if (this.autoLock > 0 && away >= this.autoLock) this.onidle()
  }
}

module.exports = { Lock }
