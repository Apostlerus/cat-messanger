// Тот, кто выпускает: дописывает выпуск в журнал (core/releases.js) и раздаёт его.
//
// В папке dir лежит хранилище журналов. Секретного ключа в нём нет: он нужен только на время записи
// и передаётся в publish.
const Corestore = require('corestore')
const crypto = require('hypercore-crypto')
const Hyperswarm = require('hyperswarm')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const { logManifest, parseRelease, parseSwitch, newer, hashFile, eachChunk, blocksOf, FILE_BLOCK, MAX_NOTES } = require('../../core/releases')

// Столько блоков уходит в журнал за одну запись
const BATCH = 64

// Сжать файл Electron (Brotli): на все файлы уходит до пары минут, зато качать людям втрое меньше.
// Модули подключаются здесь: проверки ядра запускают издателя и в Bare, где их нет
function brotli(file) {
  const zlib = require('zlib')
  const { BROTLI_PARAM_QUALITY, BROTLI_PARAM_LGWIN, BROTLI_PARAM_SIZE_HINT } = zlib.constants
  const params = { [BROTLI_PARAM_QUALITY]: 9, [BROTLI_PARAM_LGWIN]: 22, [BROTLI_PARAM_SIZE_HINT]: fs.statSync(file).size }
  const out = zlib.createBrotliCompress({ params })
  require('stream').pipeline(fs.createReadStream(file), out, () => {})
  return out
}

// Файлы папки: пути через «/», по алфавиту
function listFiles(root, inner = '') {
  const out = []
  for (const entry of fs.readdirSync(path.join(root, inner), { withFileTypes: true })) {
    const file = inner === '' ? entry.name : inner + '/' + entry.name
    if (entry.isDirectory()) out.push(...listFiles(root, file))
    else out.push(file)
  }
  return out.sort()
}

class Publisher {
  // dir        папка хранилища
  // publicKey  открытый ключ выпуска
  // bootstrap  узлы DHT; null — общая сеть Holepunch
  // old        что было до смены ключа (release:switch): [{ log, reserve }] — адрес прежнего журнала выпусков
  //            и открытый ключ запасного, который назначил замену. По ним Kot, собранный со старым ключом,
  //            находит раздающего и узнаёт о новом
  // pack       сжать файл Electron: получает путь, отдаёт перебор кусков
  constructor({ dir, publicKey, bootstrap = null, old = [], pack = brotli }) {
    this.store = new Corestore(dir)
    this.publicKey = publicKey
    this.bootstrap = bootstrap
    this.old = old
    this.pack = pack
    this.log = null
    this.files = null
    this.swarm = null
  }

  async open() {
    await this.store.ready()
    this.log = this.store.get({ manifest: logManifest(this.publicKey) })
    await this.log.ready()
    this.files = this.store.get({ name: 'files' })
    await this.files.ready()
    for (const { reserve } of this.old) await this.store.get({ manifest: logManifest(b4a.from(reserve, 'hex')) }).ready()
  }

  get key() {
    return b4a.toString(this.log.key, 'hex')
  }

  // Первая запись нового журнала. По ней видно, что журнал начат: пустой журнал дальше означает,
  // что хранилище потеряно, и писать в него нельзя — у людей уже лежит другое продолжение
  async start(keyPair) {
    if (this.log.length > 0) throw new Error('Журнал выпусков уже начат')
    await this.log.append(b4a.from(JSON.stringify({ kind: 'start' })), { keyPair })
  }

  // Последний выпуск или null
  async last() {
    if (this.log.length < 2) return null
    return parseRelease(await this.log.get(this.log.length - 1))
  }

  // Запасной ключ называет новый ключ выпуска. Запись в его журнале бывает одна: назвать второй раз тот же можно,
  // ничего не изменится, а другой — нет
  async appoint(reservePair, releaseKey, date = Date.now()) {
    const log = this.store.get({ manifest: logManifest(reservePair.publicKey) })
    await log.ready()
    if (log.length > 0 && parseSwitch(await log.get(0)) === releaseKey) return
    if (log.length > 0) throw new Error('Этим запасным ключом замену уже назначали')
    const block = b4a.from(JSON.stringify({ kind: 'key', releaseKey, date }))
    if (parseSwitch(block) === null) throw new Error('Неверный адрес нового журнала выпусков')
    await log.append(block, { keyPair: reservePair })
  }

  // Кладёт файл в журнал блоками. source — перебор кусков любой длины
  async _append(source) {
    const at = this.files.length
    let blocks = []
    let rest = []
    let size = 0
    let bytes = 0
    const flush = async (all) => {
      if (blocks.length > 0 && (all || blocks.length >= BATCH)) {
        await this.files.append(blocks)
        blocks = []
      }
    }
    for await (const chunk of source) {
      bytes += chunk.byteLength
      for (let from = 0; from < chunk.byteLength; ) {
        const piece = chunk.subarray(from, from + FILE_BLOCK - size)
        rest.push(piece)
        size += piece.byteLength
        from += piece.byteLength
        if (size < FILE_BLOCK) continue
        blocks.push(b4a.concat(rest))
        rest = []
        size = 0
        await flush(false)
      }
    }
    if (size > 0) blocks.push(b4a.concat(rest))
    await flush(true)
    return { at, blocks: this.files.length - at, bytes }
  }

  // Electron целиком: всё, что лежит рядом с Kot.exe, кроме resources
  async _addShell(dir, version) {
    const files = []
    for (const file of listFiles(dir)) {
      if (file.startsWith('resources/')) continue
      const full = path.join(dir, ...file.split('/'))
      const { size } = fs.statSync(full)
      const hash = await hashFile(full)
      files.push({ path: file, size, hash, ...(await this._append(this.pack(full))) })
    }
    return { version, files }
  }

  // Выпускает то, что лежит в папке code. Возвращает, сколько файлов и байтов пришлось добавить.
  //   electron  под какой Electron собрано
  //   base      самый ранний Electron, в котором этот код работает; он же, если не сказано другое
  //   shell     папка собранного приложения: из неё берётся Electron для тех, у кого он прежний
  async publish({ code, electron, base = electron, shell = null, notes = '', keyPair, date = Date.now() }) {
    if (this.log.length === 0) throw new Error('Журнал выпусков пуст: хранилище потеряно или не начато')
    const { version } = JSON.parse(fs.readFileSync(path.join(code, 'package.json'), 'utf8'))
    if (notes.length > MAX_NOTES) throw new Error('«Что нового» длиннее ' + MAX_NOTES + ' знаков')
    const last = await this.last()
    if (last !== null && !newer(version, last.version)) {
      throw new Error('Уже выпущена версия ' + last.version + ', а здесь ' + version + '. Увеличьте версию в package.json')
    }

    const store = b4a.toString(this.files.key, 'hex')
    const known = new Map()
    if (last !== null && last.store === store) for (const file of last.files) known.set(file.hash + ':' + file.size, file.at)

    const files = []
    const added = { files: 0, bytes: 0 }
    for (const file of listFiles(code)) {
      const full = path.join(code, ...file.split('/'))
      const { size } = fs.statSync(full)
      const hash = await hashFile(full)
      let at = known.get(hash + ':' + size)
      if (at === undefined) {
        at = this.files.length
        let blocks = []
        await eachChunk(full, async (chunk) => {
          blocks.push(chunk)
          if (blocks.length < BATCH) return
          await this.files.append(blocks)
          blocks = []
        })
        if (blocks.length > 0) await this.files.append(blocks)
        if (this.files.length !== at + blocksOf(size)) throw new Error('Файл изменился во время выпуска: ' + file)
        known.set(hash + ':' + size, at)
        added.files++
        added.bytes += size
      }
      files.push({ path: file, size, hash, at })
    }

    // Electron кладём, только когда он сменился. Дальше каждый выпуск показывает на то же место: кто пропустил
    // тот, с которым Electron пришёл, получит его с любым следующим
    const had = last === null || last.store !== store ? null : last.shell
    let own = null
    if (had !== null && had.version === electron) own = had
    else if (electron !== base || had !== null) {
      if (shell === null) throw new Error('Electron сменился: нужна папка сборки, чтобы взять его оттуда')
      own = await this._addShell(shell, electron)
    }
    const shellBytes = own === null || own === had ? 0 : own.files.reduce((sum, file) => sum + file.bytes, 0)

    const block = b4a.from(JSON.stringify({ kind: 'release', version, electron: base, notes, date, store, files, ...(own === null ? {} : { shell: own }) }))
    // Теми же глазами, какими выпуск увидит приложение: то, что оно не примет, в журнал не попадёт
    const seen = parseRelease(block)
    if (seen === null || (own !== null && seen.shell === null)) throw new Error('Такой выпуск приложение не примет: проверьте версию и имена файлов')
    await this.log.append(block, { keyPair })
    return { version, total: files.length, added, shell: own === null ? null : { version: own.version, bytes: shellBytes } }
  }

  // Выйти в сеть и отдавать выпуски, пока открыт
  async serve({ onpeers = () => {} } = {}) {
    this.swarm = new Hyperswarm(this.bootstrap ? { bootstrap: this.bootstrap } : {})
    this.swarm.on('connection', (connection) => {
      connection.on('error', () => {})
      this.store.replicate(connection)
      onpeers(this.swarm.connections.size)
      connection.on('close', () => onpeers(this.swarm.connections.size))
    })
    const keys = [this.log.key, ...this.old.map(({ log }) => b4a.from(log, 'hex'))]
    await Promise.all(keys.map((key) => this.swarm.join(crypto.discoveryKey(key), { server: true, client: true }).flushed()))
  }

  // Хранилище потеряно, а ключ цел: журнал можно взять у тех, у кого он есть. Отвечает, получилось ли
  async recover(timeout) {
    const deadline = Date.now() + timeout
    while (this.log.length === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 200))
    // Нужна и последняя запись: по ней видно, какая версия выпущена последней
    if (this.log.length > 0) await this.log.get(this.log.length - 1, { timeout: Math.max(1000, deadline - Date.now()) })
    return this.log.length > 0
  }

  async close() {
    if (this.swarm !== null) await this.swarm.destroy()
    await this.store.close()
  }
}

module.exports = { Publisher, listFiles }
