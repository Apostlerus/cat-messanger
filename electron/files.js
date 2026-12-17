// Файлы сообщений и диск компьютера (с 0.17.0). Работает в главном процессе: у окна нет ни диска, ни путей.
//
// Отправка. Окно получает файл, который человек выбрал скрепкой или бросил на чат, и через preload узнаёт его путь
// (webUtils.getPathForFile). Путь окну не отдаётся: главный процесс выдаёт взамен случайный ярлык (ticket), и
// команда ядру file.send идёт с ярлыком. Так страница может отправить только тот файл, который человек сам выбрал.
//
// Получение. Ядро держит файл в своём журнале (core/pictures.js). «Сохранить как…» спрашивает место и пишет туда;
// «Открыть» пишет в «Загрузки\Kot» и открывает программой Windows. Исполняемые файлы Kot сам не открывает
// никогда: только показывает в папке. Их мог прислать кто угодно, а двойной щелчок по ним — это запуск.
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024
// Ярлык живёт, пока окно собирает сообщение: человек может долго писать подпись
const TICKET_TTL = 6 * 60 * 60 * 1000

// Что Windows запускает, а не открывает. Список с запасом: лишнее просто откроется через папку
const RUNNABLE = new Set(
  (
    'exe com scr pif bat cmd btm msi msp mst msc cpl ps1 ps1xml ps2 psc1 psd1 psm1 vbs vbe js jse wsf wsh ws hta jar lnk url ' +
    'reg inf scf appref-ms application gadget vb sct shs diagcab msix msixbundle appx appxbundle chm dll sys drv ocx xll'
  ).split(' ')
)

const runnable = (name) => {
  const ext = path.extname(name).slice(1).toLowerCase()
  return RUNNABLE.has(ext)
}

// Имя, под которым файл ляжет на диск: без знаков, запрещённых в Windows, и не из зарезервированных
function diskName(name) {
  let clean = String(name || 'файл')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/, '')
  if (clean === '') clean = 'файл'
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(clean)) clean = '_' + clean
  return clean
}

// Свободное имя в папке: «отчёт.pdf», «отчёт (2).pdf»…
function freePath(dir, name) {
  const ext = path.extname(name)
  const stem = name.slice(0, name.length - ext.length)
  for (let n = 1; ; n++) {
    const candidate = path.join(dir, n === 1 ? name : stem + ' (' + n + ')' + ext)
    if (!fs.existsSync(candidate) && !fs.existsSync(candidate + '.kot-part')) return candidate
  }
}

class Files {
  // call(method, params) — команда ядру; downloads() — папка «Загрузки»; open, show — открыть файл и показать в папке;
  // ask(name) — спросить, куда сохранить (null — передумали)
  constructor({ call, downloads, open, show, ask }) {
    this.call = call
    this.downloads = downloads
    this.open = open
    this.show = show
    this.ask = ask
    this.tickets = new Map() // ярлык -> { path, name, size, at }
    this.written = new Map() // 'чат:место' -> куда файл уже записан в «Загрузки\Kot» в этот запуск
  }

  // Человек выбрал файл. Ответ: ярлык, имя и размер
  async offer(file) {
    if (typeof file !== 'string' || file === '' || !path.isAbsolute(file)) throw new Error('Файл не удалось прочитать')
    let stat
    try {
      stat = await fs.promises.stat(file)
    } catch {
      throw new Error('Файл не удалось прочитать')
    }
    if (!stat.isFile()) throw new Error('Папку целиком не отправить: только файлы')
    if (stat.size === 0) throw new Error('Файл пустой')
    if (stat.size > MAX_FILE_BYTES) throw new Error('Файл больше 2 ГБ не отправляется')
    const now = Date.now()
    for (const [key, one] of this.tickets) if (now - one.at > TICKET_TTL) this.tickets.delete(key)
    const ticket = crypto.randomBytes(16).toString('hex')
    const name = path.basename(file)
    this.tickets.set(ticket, { path: file, name, size: stat.size, at: now })
    return { ticket, name, size: stat.size }
  }

  // Команда file.send от окна: ярлык меняется на путь. Путь, присланный окном, не принимается
  resolve(params) {
    const one = this.tickets.get(String(params.ticket || ''))
    if (one === undefined) throw new Error('Файл больше не выбран: выберите его ещё раз')
    const { path: ignored, ...rest } = params
    return { ...rest, path: one.path, name: one.name }
  }

  // Отправка ушла: ярлык больше не нужен
  done(ticket) {
    this.tickets.delete(String(ticket || ''))
  }

  async _write(id, pos, to) {
    await fs.promises.mkdir(path.dirname(to), { recursive: true })
    return this.call('file.export', { id, pos, to })
  }

  // Записать в «Загрузки\Kot» (или найти записанное раньше в этот запуск)
  async _local(id, pos, name) {
    const key = id + ':' + pos
    const before = this.written.get(key)
    if (before !== undefined && fs.existsSync(before)) return before
    const dir = path.join(this.downloads(), 'Kot')
    await fs.promises.mkdir(dir, { recursive: true })
    const { path: written } = await this._write(id, pos, freePath(dir, diskName(name)))
    this.written.set(key, written)
    return written
  }

  async action(action, payload) {
    if (action === 'save') {
      const to = await this.ask(diskName(payload.name))
      if (to === null) return null
      const { path: written } = await this._write(String(payload.id), Number(payload.pos), to)
      return { path: written }
    }
    if (action === 'open') {
      const name = diskName(payload.name)
      const written = await this._local(String(payload.id), Number(payload.pos), name)
      if (runnable(name)) {
        this.show(written)
        return { opened: false, shown: true }
      }
      const failed = await this.open(written)
      if (failed) throw new Error('Windows не нашла, чем открыть этот файл. Он лежит в «Загрузки\\Kot»')
      return { opened: true, shown: false }
    }
    if (action === 'show') {
      const written = await this._local(String(payload.id), Number(payload.pos), diskName(payload.name))
      this.show(written)
      return { opened: false, shown: true }
    }
    throw new Error('Неизвестная команда: ' + action)
  }
}

module.exports = { Files, runnable, diskName, MAX_FILE_BYTES }
