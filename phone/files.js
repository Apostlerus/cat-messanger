// Файлы сообщений и телефон: то же, чем на компьютере занят electron/files.js.
//
// Отправка. Файл человек выбирает в окне системы, и приложение Android запоминает его под случайным ярлыком
// (mobile/modules/kot-core, Picked.kt). Когда окно просит отправить, система открывает файл и отдаёт его номер:
// ядро живёт в том же процессе и читает его прямо с места. Копии большого файла поэтому не бывает.
//
// Получение. «Сохранить» кладёт файл в «Загрузки», а картинку — в галерею, в папку Kot. Место даёт система, и пишем
// мы тоже в уже открытый файл. «Открыть», «Поделиться» и «Копировать картинку» отдают файл другой программе, а той
// нужна копия: она лежит в закрытой для других папке Kot и только на время. На такой же копии картинки дорисовывают.
// Копии стираются при запуске и когда Kot закрывают код-паролем, а через час — когда в Kot вернулись: внутри они уже
// не зашифрованы.
const fs = require('fs')
const path = require('path')
const b4a = require('b4a')
const { PICTURE_EXT, diskName, extension } = require('../electron/filenames')
const { t } = require('../core/lang')

const COPY_TTL = 60 * 60 * 1000
// Это не открывают, а ставят. Прислать такое может кто угодно, поэтому сам Kot программ не предлагает
const PROGRAMS = new Set(['apk', 'apks', 'apkm', 'xapk', 'aab'])

class Files {
  // dir   папка временных копий; ask(что, параметры) — просьба к системе; call(method, params) — команда ядру
  constructor({ dir, ask, call }) {
    this.dir = dir
    this.ask = ask
    this.call = call
    this.next = 1
    this.copies = new Map() // 'чат:место' -> { folder, file, at }
  }

  // Отправить выбранный файл. Ярлык остаётся у системы, пока файл не ушёл: после отказа человек попробует ещё раз
  async send(params) {
    const { ticket } = params
    const { fd, size, name, mime } = await this.ask('file.open', { ticket: String(ticket || '') })
    const chunks = fs.createReadStream(null, { fd, highWaterMark: 64 * 1024 })
    // Ядро отказало раньше, чем начало читать (чат закрыт): ошибка достанется ему, а не потоку
    chunks.on('error', () => {})
    try {
      await this.call('file.send', { id: params.id, text: params.text, reply: params.reply, ticket, name, mime, source: { chunks, size } })
    } finally {
      chunks.destroy()
    }
    await this.ask('file.forget', { ticket })
    return null
  }

  // Отправить выбранную картинку: она уже уменьшена и лежит у системы под таким же ярлыком, а ядру нужны сами байты
  async sendPicture({ ticket, ...params }) {
    const { fd } = await this.ask('file.open', { ticket: String(ticket) })
    const chunks = []
    for await (const chunk of fs.createReadStream(null, { fd, highWaterMark: 64 * 1024 })) chunks.push(chunk)
    await this.call('picture.send', { ...params, data: b4a.toString(b4a.concat(chunks), 'base64') })
    await this.ask('file.forget', { ticket })
    return null
  }

  // Записать в «Загрузки» или в галерею: fill пишет в открытый поток. Ответ — под каким именем легло
  async _save(where, name, fill) {
    const { fd, uri } = await this.ask('file.create', { where, name })
    const out = fs.createWriteStream(null, { fd })
    try {
      await fill(out)
    } catch (err) {
      out.destroy()
      await this.ask('file.finish', { uri, ok: false })
      throw err
    }
    return { path: await this.ask('file.finish', { uri, ok: true }) }
  }

  async _picture(id, pos) {
    const picture = await this.call('picture.read', { id, pos })
    if (picture === null) throw new Error(t('Картинка ещё не загрузилась'))
    return { bytes: b4a.from(picture.data, 'base64'), ext: PICTURE_EXT[picture.mime] || '' }
  }

  // Копия для другой программы; write(куда) её записывает. Та же самая второй раз не пишется
  async _copy(key, name, write) {
    const before = this.copies.get(key)
    if (before !== undefined && fs.existsSync(before.file)) {
      before.at = Date.now()
      return before.file
    }
    const folder = path.join(this.dir, String(this.next++))
    const file = path.join(folder, name)
    await fs.promises.mkdir(folder, { recursive: true })
    this.copies.set(key, { folder, file, at: Date.now() })
    try {
      await write(file)
    } catch (err) {
      this.copies.delete(key)
      fs.rmSync(folder, { recursive: true, force: true })
      throw err
    }
    return file
  }

  // Временная копия картинки из сообщения. Поделиться, скопировать и дорисовать берут одну и ту же
  async _pictureCopy(id, pos, key, name) {
    const { bytes, ext } = await this._picture(id, pos)
    return this._copy(key, name + ext, (to) => fs.promises.writeFile(to, bytes))
  }

  async action(action, payload) {
    try {
      return await this._do(action, payload)
    } catch (err) {
      if (err.code === 'ENOSPC') throw new Error(t('На телефоне не хватает места'))
      throw err
    }
  }

  async _do(action, payload) {
    const id = String(payload.id)
    const pos = Number(payload.pos)
    const name = diskName(payload.name)
    const key = id + ':' + pos
    const show = (file, share) => this.ask('file.show', { path: file, share })
    switch (action) {
      case 'save':
        return this._save('downloads', name, (out) => this.call('file.export', { id, pos, out }))
      case 'open':
      case 'share': {
        if (action === 'open' && PROGRAMS.has(extension(name))) throw new Error(t('Kot сам не ставит программы. Если отправителю доверяете, сохраните файл и откройте его из «Загрузок»'))
        await show(await this._copy(key, name, (to) => this.call('file.export', { id, pos, to })), action === 'share')
        return { opened: true, shown: false }
      }
      case 'savePicture': {
        const { bytes, ext } = await this._picture(id, pos)
        return this._save('pictures', name + ext, (out) => new Promise((resolve, reject) => {
          out.on('error', reject)
          out.on('close', resolve)
          out.end(bytes)
        }))
      }
      case 'sharePicture':
        await show(await this._pictureCopy(id, pos, key, name), true)
        return null
      // Другим программам картинку отдаёт сам Kot, из временной копии: вставить её можно, пока та цела
      case 'copyPicture':
        await this.ask('clipboard.picture', { path: await this._pictureCopy(id, pos, key, name) })
        return null
      // На картинке дорисовывают: окну достаётся, где лежит её копия
      case 'drawPicture':
        return { path: await this._pictureCopy(id, pos, key, name) }
      default:
        throw new Error(t('Неизвестная команда: {action}', { action }))
    }
  }

  // Стереть все копии. Делает это и запуск: прошлый Kot мог их не убрать
  clear() {
    this.copies.clear()
    fs.rmSync(this.dir, { recursive: true, force: true })
  }

  // В Kot вернулись: давние копии больше не нужны
  tidy(now = Date.now()) {
    for (const [key, { folder, at }] of this.copies) {
      if (now - at < COPY_TTL) continue
      this.copies.delete(key)
      fs.rmSync(folder, { recursive: true, force: true })
    }
  }
}

module.exports = { Files }
