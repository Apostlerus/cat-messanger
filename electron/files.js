// Файлы сообщений и диск компьютера (с 0.17.0). Работает в главном процессе: у окна нет ни диска, ни путей.
//
// Отправка. Окно получает файл, который человек выбрал скрепкой или бросил на чат, и через preload узнаёт его путь
// (webUtils.getPathForFile). Путь окну не отдаётся: главный процесс выдаёт взамен случайный ярлык (ticket), и
// команда ядру file.send идёт с ярлыком. Так страница может отправить только тот файл, который человек сам выбрал.
//
// Получение. Ядро держит файл в своём журнале (core/pictures.js). «Сохранить как…» спрашивает место и пишет туда;
// «Открыть» пишет в папку Kot в «Загрузках» и открывает той программой, какой открыла бы система. Сам Kot открывает
// только известные виды файлов (openable в electron/filenames.js), остальные показывает в папке: прислать их мог
// кто угодно, а двойной щелчок по программе — это запуск.
// В Windows файл получает отметку «из интернета», как скачанный браузером: перед запуском программы система спросит,
// а документ Word откроется без макросов.
//
// Картинки сообщений (с 0.22.0). «Сохранить как…» пишет на диск те же байты, что пришли. «Копировать» кладёт картинку
// в буфер обмена: окно рисует её и отдаёт уже в PNG, так же копируется и первый кадр анимации.
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { PICTURE_EXT, diskName, openable } = require('./filenames')
const { t } = require('../core/lang')

const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024
// Ярлык живёт, пока окно собирает сообщение: человек может долго писать подпись
const TICKET_TTL = 6 * 60 * 60 * 1000

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// Свободное имя в папке: «отчёт.pdf», «отчёт (2).pdf»…
function freePath(dir, name) {
  const ext = path.extname(name)
  const stem = name.slice(0, name.length - ext.length)
  for (let n = 1; ; n++) {
    const candidate = path.join(dir, n === 1 ? name : stem + ' (' + n + ')' + ext)
    if (!fs.existsSync(candidate) && !fs.existsSync(candidate + '.kot-part')) return candidate
  }
}

// Отметка «файл из интернета» — дополнительный поток файла в NTFS. На дисках без таких потоков (флешка) её не бывает
async function markForeign(file) {
  if (process.platform !== 'win32') return
  await fs.promises.writeFile(file + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n').catch(() => {})
}

class Files {
  // call(method, params) — команда ядру; downloads() — папка «Загрузки»; open, show — открыть файл и показать в папке;
  // ask(name) — спросить, куда сохранить (null — передумали); copy(png) — картинка в буфер обмена
  constructor({ call, downloads, open, show, ask, copy }) {
    this.call = call
    this.downloads = downloads
    this.open = open
    this.show = show
    this.ask = ask
    this.copy = copy
    this.tickets = new Map() // ярлык -> { path, name, size, at }
    this.written = new Map() // 'чат:место' -> куда файл уже записан в «Загрузки\Kot» в этот запуск
  }

  // Человек выбрал файл. Ответ: ярлык, имя и размер
  async offer(file) {
    if (typeof file !== 'string' || file === '' || !path.isAbsolute(file)) throw new Error(t('Файл не удалось прочитать'))
    let stat
    try {
      stat = await fs.promises.stat(file)
    } catch {
      throw new Error(t('Файл не удалось прочитать'))
    }
    if (!stat.isFile()) throw new Error(t('Папку целиком не отправить: только файлы'))
    if (stat.size === 0) throw new Error(t('Файл пустой'))
    if (stat.size > MAX_FILE_BYTES) throw new Error(t('Файл больше 2 ГБ не отправляется'))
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
    if (one === undefined) throw new Error(t('Файл больше не выбран: выберите его ещё раз'))
    const { path: ignored, source: foreign, ...rest } = params
    return { ...rest, path: one.path, name: one.name }
  }

  // Отправка ушла: ярлык больше не нужен
  done(ticket) {
    this.tickets.delete(String(ticket || ''))
  }

  async _write(id, pos, to) {
    await fs.promises.mkdir(path.dirname(to), { recursive: true })
    const result = await this.call('file.export', { id, pos, to })
    await markForeign(result.path)
    return result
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
      if (!openable(name)) {
        this.show(written)
        return { opened: false, shown: true }
      }
      const failed = await this.open(written)
      if (failed) throw new Error(t('В системе нет программы, которая открывает такие файлы. Он лежит в «Загрузках», в папке Kot'))
      return { opened: true, shown: false }
    }
    if (action === 'show') {
      const written = await this._local(String(payload.id), Number(payload.pos), diskName(payload.name))
      this.show(written)
      return { opened: false, shown: true }
    }
    if (action === 'savePicture') {
      const picture = await this.call('picture.read', { id: String(payload.id), pos: Number(payload.pos) })
      if (picture === null) throw new Error(t('Картинка ещё не загрузилась'))
      const to = await this.ask(diskName(payload.name) + (PICTURE_EXT[picture.mime] || ''))
      if (to === null) return null
      // Как и файл: сначала рядом, потом под своим именем. Недописанной картинки под ним не бывает
      const part = to + '.kot-part'
      await fs.promises.mkdir(path.dirname(to), { recursive: true })
      try {
        await fs.promises.writeFile(part, Buffer.from(picture.data, 'base64'))
        await fs.promises.rename(part, to)
      } catch (err) {
        await fs.promises.rm(part, { force: true }).catch(() => {})
        throw err
      }
      return { path: to }
    }
    if (action === 'copyPicture') {
      const png = Buffer.from(String(payload.data || ''), 'base64')
      if (!png.subarray(0, PNG.length).equals(PNG)) throw new Error(t('Картинку не удалось скопировать'))
      await this.copy(png)
      return null
    }
    throw new Error(t('Неизвестная команда: {action}', { action }))
  }
}

module.exports = { Files, MAX_FILE_BYTES }
