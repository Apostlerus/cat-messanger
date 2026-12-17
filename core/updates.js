// Обновление приложения по той же сети, что и переписка.
//
// Что выпущено, записано в журнале выпусков (core/releases.js). Приложение держит его открытым на всех
// соединениях: и с тем, кто выпускает, и с собеседниками. Поэтому новая версия приходит от любого, у кого
// она уже есть, а общего места, где видно всех пользователей Kot, в сети нет: приложение ищет раздающего,
// но само себя не объявляет.
//
// Увидев версию новее своей, приложение собирает её целиком в соседней папке: неизменившиеся файлы
// берёт у себя, остальные скачивает и сверяет каждый с отпечатком из подписанной записи. Готовую папку
// ставит на место запускатель (launcher/main.js) при следующем запуске.
//
// Рядом с папкой кода (root/kot):
//   root/kot.part   собирается сейчас
//   root/kot.next   готова и ждёт запуска
//   root/kot.skip   версия, которую человек решил пропустить: её не ставим и о ней не напоминаем.
//                   Запускатель про этот файл не знает: пропущенную версию мы просто не держим в kot.next
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const { newer, parseRelease, Digest, eachChunk, hashFile, blocksOf, FILE_BLOCK } = require('./releases')

// Через столько ещё раз пробуем то, что не вышло из-за диска: нет места, файл занят
const RETRY = 10 * 60 * 1000

class Updates {
  // store     хранилище журналов (Corestore) этого устройства
  // swarm     сеть, в которой искать раздающего
  // key       адрес журнала выпусков (hex)
  // root      папка, где лежит kot; version и electron — что работает сейчас
  // bad       версия, от которой запускатель уже отказался: её не ставим
  // onchange  вызывается, когда меняется state()
  constructor({ store, swarm, key, root, version, electron, bad = null, retry = RETRY, onchange }) {
    this.store = store.namespace('updates')
    this.swarm = swarm
    this.key = key
    this.root = root
    this.version = version
    this.electron = electron
    this.bad = bad
    this.retry = retry
    this.onchange = onchange

    this.target = null // выпуск, которым сейчас занимаемся
    this.log = null
    this.files = null // журнал файлов выпуска, который скачиваем
    this.discovery = null
    this.ranges = new Set()
    this.timer = null
    this.running = null
    this.again = false
    this.closed = false
    // none     новее ничего нет
    // loading  скачивается
    // ready    собрана, встанет при следующем запуске
    // manual   собрана под другой Electron: его эта часть не меняет, нужна полная сборка
    // blocked  в папку программы нельзя писать
    // skipped  человек решил эту версию пропустить; следующая придёт как обычно
    this.current = { state: 'none', version: null, notes: '' }
    this.skipped = readSkip(root)
  }

  // Нашлось ли соединение только ради обновлений: на том конце раздающий, а не собеседник
  isService({ topics }) {
    const own = this.log === null ? null : this.log.discoveryKey
    return own !== null && topics.length > 0 && topics.every((topic) => b4a.equals(topic, own))
  }

  state() {
    return this.current
  }

  async open() {
    this.log = this.store.get({ key: b4a.from(this.key, 'hex') })
    await this.log.ready()
    this.log.on('append', () => this.check())
    // Только ищем. Объявить себя (server: true) значило бы показать адрес этого компьютера любому, кто знает журнал
    this.discovery = this.swarm.join(this.log.discoveryKey, { server: false, client: true })
    this.check()
  }

  // Смотрит последний выпуск. Вызовы идут по одному; пришедшее по ходу изменение даёт ещё один проход
  check() {
    if (this.closed) return Promise.resolve()
    this.again = true
    if (this.running === null) {
      this.running = this._loop().finally(() => {
        this.running = null
      })
    }
    return this.running
  }

  async _loop() {
    while (this.again && !this.closed) {
      this.again = false
      try {
        await this._check()
      } catch (err) {
        if (this.closed) return
        this._set(err.blocked ? 'blocked' : 'none', this.target)
        if (!err.blocked) this._later()
      }
    }
  }

  _later() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.check(), this.retry)
  }

  _set(state, release = null) {
    const next = { state, version: null, notes: '' }
    if (state !== 'none' && release !== null) Object.assign(next, { version: release.version, notes: release.notes })
    if (JSON.stringify(next) === JSON.stringify(this.current)) return
    this.current = next
    this.onchange(next)
  }

  async _check() {
    this.target = null
    if (this.log.length === 0) return
    const block = await this.log.get(this.log.length - 1)
    if (block === null) return
    const release = parseRelease(block)
    if (release === null || !newer(release.version, this.version) || release.version === this.bad) return this._set('none')
    this.target = release
    if (release.version === this.skipped) {
      // Собранная раньше пропущенная версия не должна встать при следующем запуске
      if (this._staged() === release.version) removeDir(path.join(this.root, 'kot.next'))
      return this._set('skipped', release)
    }

    if (release.electron !== this.electron) return this._set('manual', release)
    if (this._staged() !== release.version) {
      this._set('loading', release)
      await this._stage(release)
      // Пока собирали, вышла ещё одна: собранная останется, если новую не успеем
      if (this.closed) return
    }
    this._set('ready', release)
  }

  // Пропустить версию (version) или передумать (null). Решение переживает перезапуск: оно в root/kot.skip
  skip(version) {
    const file = path.join(this.root, 'kot.skip')
    if (version === null) fs.rmSync(file, { force: true })
    else {
      fs.writeFileSync(file + '.tmp', String(version))
      fs.renameSync(file + '.tmp', file)
    }
    this.skipped = version
    return this.check()
  }

  // Какая версия уже собрана и ждёт запуска
  _staged() {
    try {
      return JSON.parse(b4a.toString(fs.readFileSync(path.join(this.root, 'kot.next', 'package.json')))).version
    } catch {
      return null
    }
  }

  async _stage(release) {
    const part = path.join(this.root, 'kot.part')
    const next = path.join(this.root, 'kot.next')
    const remove = removeDir
    try {
      remove(part)
      // Без recursive: с ним Bare на запрет записи отвечает «нет такой папки», и причина теряется
      fs.mkdirSync(part)
    } catch (err) {
      err.blocked = ['EACCES', 'EPERM', 'EROFS'].includes(err.code)
      throw err
    }

    const key = b4a.from(release.store, 'hex')
    if (this.files !== null && !b4a.equals(this.files.key, key)) {
      await this.files.close()
      this.files = null
    }
    if (this.files === null) {
      this.files = this.store.get({ key })
      await this.files.ready()
    }

    // Сначала просим всё недостающее сразу, потом собираем по одному файлу
    const wanted = []
    for (const file of release.files) {
      if (this.closed) return
      const own = path.join(this.root, 'kot', ...file.path.split('/'))
      const to = path.join(part, ...file.path.split('/'))
      fs.mkdirSync(path.dirname(to), { recursive: true })
      if (await this._same(own, file)) await this._write(to, file, (onchunk) => eachChunk(own, onchunk))
      else {
        wanted.push({ file, to })
        this._want(file)
      }
    }
    for (const { file, to } of wanted) {
      await this._write(to, file, async (onchunk) => {
        for (let i = 0; i < blocksOf(file.size); i++) {
          const chunk = await this.files.get(file.at + i)
          if (chunk === null || chunk.byteLength > FILE_BLOCK) throw new Error('Файл выпуска повреждён: ' + file.path)
          await onchunk(chunk)
        }
      })
      if (this.closed) return
    }
    for (const range of this.ranges) range.destroy()
    this.ranges.clear()
    // Папка появляется под этим именем, только когда в ней всё
    remove(next)
    await this._rename(part, next)
    // Пока собирали, версию пропустили: собранное не должно встать при запуске
    if (this.skipped === release.version) remove(next)
  }

  // Только что записанную папку может держать антивирус: пробуем ещё несколько секунд
  async _rename(from, to) {
    for (let left = 20; ; left--) {
      try {
        return fs.renameSync(from, to)
      } catch (err) {
        if (left === 0 || this.closed) throw err
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
  }

  _want(file) {
    if (file.size > 0) this.ranges.add(this.files.download({ start: file.at, end: file.at + blocksOf(file.size) }))
  }

  // Такой ли файл уже есть в работающей версии
  async _same(own, file) {
    try {
      if (fs.statSync(own).size !== file.size) return false
      return (await hashFile(own)) === file.hash
    } catch {
      return false
    }
  }

  // Записывает файл и сверяет записанное с отпечатком
  async _write(to, file, source) {
    const digest = new Digest()
    let size = 0
    const handle = await fs.promises.open(to, 'w')
    try {
      await source(async (chunk) => {
        digest.update(chunk)
        size += chunk.byteLength
        for (let done = 0; done < chunk.byteLength; ) {
          const { bytesWritten } = await handle.write(chunk, done, chunk.byteLength - done)
          done += bytesWritten
        }
      })
    } finally {
      await handle.close()
    }
    if (size !== file.size || digest.final() !== file.hash) throw new Error('Файл выпуска не сошёлся с отпечатком: ' + file.path)
  }

  async close() {
    this.closed = true
    clearTimeout(this.timer)
    for (const range of this.ranges) range.destroy()
    // Закрытый журнал отпускает тех, кто ждёт его блоков
    if (this.files !== null) await this.files.close().catch(() => {})
    if (this.log !== null) await this.log.close().catch(() => {})
    if (this.running !== null) await this.running.catch(() => {})
    await this.store.close().catch(() => {})
  }
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
}

// Какую версию человек решил пропустить: null, если никакую
function readSkip(root) {
  try {
    const text = b4a.toString(fs.readFileSync(path.join(root, 'kot.skip'))).trim()
    return /^\d+\.\d+\.\d+$/.test(text) ? text : null
  } catch {
    return null
  }
}

module.exports = { Updates }
