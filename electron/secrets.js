// Пароли чата «Сохранённые»: кто и когда может их увидеть.
//
// Ядро отдаёт пароль (saved.reveal) кому угодно из главного процесса, а главный процесс окну — только после
// код-пароля Kot. Код спрашивается один раз: дальше пароли открываются, пока не пройдёт OPEN_TIME, окно не закроют
// замком или код не уберут. Проверяет код тот же замок (electron/lock.js), поэтому пауза после ошибок общая.
//
// Скопированный пароль лежит в буфере обмена WIPE_TIME, потом стирается, если человек не скопировал что-то ещё.
// В журнал буфера обмена (Win+V, в Linux — Klipper) и на другие устройства систему просят его не класть.
const { t } = require('../core/lang')

const OPEN_TIME = 5 * 60 * 1000
const WIPE_TIME = 30 * 1000

// Буфер обмена Windows: по этим отметкам журнал и облако пропускают запись. Значение — число 0 в четырёх байтах
const PRIVATE = ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard']
// Linux: отметка, которую понимают Klipper и другие журналы буфера
const HINT = 'x-kde-passwordManagerHint'

class Secrets {
  // lock       замок приложения
  // call       запрос к ядру
  // clipboard  буфер обмена: { readText, clear, write(text) }. readText отвечает null, если прочесть буфер нельзя:
  //            Android не даёт его программе, которой нет на экране
  // onchange   пароли открылись или закрылись: ({ enabled, until })
  constructor({ lock, call, clipboard, onchange }) {
    this.lock = lock
    this.call = call
    this.clipboard = clipboard
    this.onchange = onchange
    this.until = 0
    this.timer = null
    this.copied = null // что скопировано и ещё не стёрто
    this.wiping = null
  }

  // enabled — задан ли код-пароль; until — до какого времени пароли открыты, null — закрыты; length — сколько в коде
  // знаков, null — неизвестно
  state() {
    return { enabled: this.lock.enabled, until: this._opened() ? this.until : null, length: this.lock.length }
  }

  _opened() {
    return this.lock.enabled && !this.lock.locked && Date.now() < this.until
  }

  _need() {
    if (!this.lock.enabled) throw new Error(t('Сначала задайте код-пароль: он открывает сохранённые пароли'))
    if (!this._opened()) throw new Error(t('Введите код-пароль'))
  }

  //   state         открыты ли пароли
  //   open          ввели код: passcode
  //   read          пароль и заметка к нему: id чата и место сообщения pos
  //   copy          скопировать пароль, не показывая
  async action(action, { passcode, id, pos }) {
    if (action === 'state') return this.state()
    if (action === 'open') {
      if (!this.lock.enabled) throw new Error(t('Код-пароль ещё не задан'))
      await this.lock.open(passcode)
      this.until = Date.now() + OPEN_TIME
      if (this.timer !== null) clearTimeout(this.timer)
      this.timer = setTimeout(() => this.close(), OPEN_TIME)
      this.timer.unref()
      this.onchange(this.state())
      return this.state()
    }
    if (action !== 'read' && action !== 'copy') throw new Error(t('Неизвестная команда: {action}', { action }))
    this._need()
    const secret = await this.call('saved.reveal', { id, pos })
    // Пока ядро отвечало, время могло выйти
    this._need()
    if (action === 'read') return secret
    await this.copy(secret.password)
    return { wipe: WIPE_TIME }
  }

  // Можно ли завести или исправить пароль: команда окна с такой карточкой. Завести — нужен сам код-пароль,
  // исправить — ещё и чтобы пароли были открыты
  check(method, params) {
    const card = params && params.card
    if (card === null || typeof card !== 'object' || card.kind !== 'secret') return
    if (method === 'saved.edit') this._need()
    else if (method === 'saved.add' && !this.lock.enabled) throw new Error(t('Сначала задайте код-пароль: он открывает сохранённые пароли'))
  }

  async copy(text) {
    await this.clipboard.write(text)
    this.copied = text
    if (this.wiping !== null) clearTimeout(this.wiping)
    this.wiping = setTimeout(() => this.wipe().catch(() => {}), WIPE_TIME)
  }

  // Стереть скопированный пароль, если он всё ещё в буфере. Вызывается и перед выходом из приложения
  async wipe() {
    const text = this.copied
    this.copied = null
    if (this.wiping !== null) clearTimeout(this.wiping)
    this.wiping = null
    if (text === null) return
    const now = await this.clipboard.readText()
    // Прочесть нельзя — стираем не глядя: пароль, оставшийся в буфере, хуже потерянной строки
    if (now === null || now === text) this.clipboard.clear()
  }

  close() {
    const opened = this.until !== 0
    this.until = 0
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    if (opened) this.onchange(this.state())
  }
}

// Буфер обмена системы для паролей
function privateClipboard({ clipboard, ClipboardItem }) {
  return {
    readText: () => clipboard.readText(),
    clear: () => clipboard.clear(),
    async write(text) {
      const mark = (name, value) => ['electron application/osclipboard;format="' + name + '"', new Blob([value])]
      const marks = Object.fromEntries(process.platform === 'win32' ? PRIVATE.map((name) => mark(name, new Uint8Array(4))) : [mark(HINT, 'secret')])
      try {
        await clipboard.write([new ClipboardItem({ 'text/plain': text, ...marks })])
      } catch {
        // Отметки не приняты: пароль человеку нужен, копируем как обычный текст
        await clipboard.writeText(text)
      }
    }
  }
}

module.exports = { Secrets, privateClipboard, OPEN_TIME, WIPE_TIME }
