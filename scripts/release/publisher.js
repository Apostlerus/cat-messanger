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
const { logManifest, parseRelease, phonesIn, parseSwitch, newer, hashFile, hashPart, eachChunk, blocksOf, FILE_BLOCK, MAX_NOTES, WINDOWS } = require('../../core/releases')
const { cutApk } = require('../../core/apk')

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

  // Последний выпуск или null. platform — каким его видит другая система
  async last(platform) {
    if (this.log.length < 2) return null
    return parseRelease(await this.log.get(this.log.length - 1), platform)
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

  // Кладёт файл или его часть, если такой ещё нет. known — что уже лежит в журнале, added — счёт того, что пришлось
  // добавить. Отвечает, где лежит
  async _put(full, { start, size }, known, added) {
    const hash = await hashPart(full, start, size)
    let at = known.get(hash + ':' + size)
    if (at === undefined) {
      at = this.files.length
      let blocks = []
      const onchunk = async (chunk) => {
        blocks.push(chunk)
        if (blocks.length < BATCH) return
        await this.files.append(blocks)
        blocks = []
      }
      await eachChunk(full, onchunk, start, size)
      if (blocks.length > 0) await this.files.append(blocks)
      if (this.files.length !== at + blocksOf(size)) throw new Error('Файл изменился во время выпуска: ' + full)
      known.set(hash + ':' + size, at)
      added.files++
      added.bytes += size
    }
    return { size, hash, at }
  }

  // Код из папки code
  async _addCode(code, known, added) {
    const files = []
    for (const file of listFiles(code)) {
      const full = path.join(code, ...file.split('/'))
      files.push({ path: file, ...(await this._put(full, { start: 0, size: fs.statSync(full).size }, known, added)) })
    }
    return files
  }

  // APK по кускам
  async _addApk(file, known, added) {
    const files = []
    for (const piece of await cutApk(file)) files.push(await this._put(file, piece, known, added))
    return files
  }

  // Electron для тех, у кого он прежний. Кладём, только когда он сменился. Дальше каждый выпуск показывает на то же
  // место: кто пропустил тот, с которым Electron пришёл, получит его с любым следующим. had — что было в прошлом
  async _shellOf({ electron, base = electron, shell = null }, had) {
    if (had !== null && had.version === electron) return { own: had, bytes: 0 }
    if (electron === base && had === null) return { own: null, bytes: 0 }
    if (shell === null) throw new Error('Electron сменился: нужна папка сборки, чтобы взять его оттуда')
    const own = await this._addShell(shell, electron)
    return { own, bytes: own.files.reduce((sum, file) => sum + file.bytes, 0) }
  }

  // Выпускает то, что лежит в папке code. Возвращает, сколько файлов и байтов пришлось добавить.
  //   electron  под какой Electron собрано
  //   base      самый ранний Electron, в котором этот код работает; он же, если не сказано другое
  //   shell     папка собранного приложения: из неё берётся Electron для тех, у кого он прежний
  //   notes     что нового, по-русски; notesEn — то же по-английски, может быть пустым
  //   others    сборки той же версии для других систем: { 'linux-x64': { code, electron, base, shell } }
  //   apks      она же для телефонов: { 'android-arm64': файл }. Нет — в записи остаётся прежний APK: его ещё не все
  //             забрали
  async publish({ code, electron, base = electron, shell = null, others = {}, apks = {}, notes = '', notesEn = '', keyPair, date = Date.now() }) {
    if (this.log.length === 0) throw new Error('Журнал выпусков пуст: хранилище потеряно или не начато')
    const { version } = JSON.parse(fs.readFileSync(path.join(code, 'package.json'), 'utf8'))
    if (notes.length > MAX_NOTES || notesEn.length > MAX_NOTES) throw new Error('«Что нового» длиннее ' + MAX_NOTES + ' знаков')
    const words = { notes, ...(notesEn !== '' && { notesEn }) }
    const last = await this.last()
    if (last !== null && !newer(version, last.version)) {
      throw new Error('Уже выпущена версия ' + last.version + ', а здесь ' + version + '. Увеличьте версию в package.json')
    }

    const store = b4a.toString(this.files.key, 'hex')
    const before = new Map()
    const had = this.log.length < 2 ? [] : phonesIn(await this.log.get(this.log.length - 1))
    for (const platform of [WINDOWS, ...Object.keys(others), ...had]) {
      const release = await this.last(platform)
      if (release !== null && release.store === store) before.set(platform, release)
    }
    const known = new Map()
    for (const release of before.values()) for (const file of release.files) known.set(file.hash + ':' + file.size, file.at)
    const hadShell = (platform) => (before.has(platform) ? before.get(platform).shell : null)

    const added = { files: 0, bytes: 0 }
    const files = await this._addCode(code, known, added)
    const { own, bytes } = await this._shellOf({ electron, base, shell }, hadShell(WINDOWS))
    const entry = { kind: 'release', version, electron: base, ...words, date, store, files, ...(own === null ? {} : { shell: own }) }
    const shells = { [WINDOWS]: own === null ? null : { version: own.version, bytes } }

    for (const [platform, other] of Object.entries(others)) {
      const built = JSON.parse(fs.readFileSync(path.join(other.code, 'package.json'), 'utf8')).version
      if (built !== version) throw new Error('Сборка для ' + platform + ' другой версии: ' + built + ' вместо ' + version)
      const all = new Map((await this._addCode(other.code, known, added)).map((file) => [file.path, file]))
      const same = (file) => all.has(file.path) && all.get(file.path).hash === file.hash
      const without = files.filter((file) => !same(file)).map((file) => file.path)
      for (const file of files) if (same(file)) all.delete(file.path)
      const { own: theirs, bytes: size } = await this._shellOf(other, hadShell(platform))
      entry.others = { ...entry.others, [platform]: { electron: other.base || other.electron, without, files: [...all.values()], ...(theirs === null ? {} : { shell: theirs }) } }
      shells[platform] = theirs === null ? null : { version: theirs.version, bytes: size }
    }

    const phones = {}
    const phone = { files: 0, bytes: 0 }
    for (const platform of had) {
      if (!before.has(platform)) continue
      const { version, notes, notesEn, date, files } = before.get(platform)
      phones[platform] = { version, notes, ...(notesEn !== '' && { notesEn }), date, files }
    }
    for (const [platform, file] of Object.entries(apks)) phones[platform] = { version, ...words, date, files: await this._addApk(file, known, phone) }
    if (Object.keys(phones).length > 0) entry.others = { ...entry.others, ...phones }

    const block = b4a.from(JSON.stringify(entry))
    // Теми же глазами, какими выпуск увидит приложение в каждой системе: то, что оно не примет, в журнал не попадёт
    for (const [platform, sent] of Object.entries(shells)) {
      const seen = parseRelease(block, platform)
      if (seen === null || (sent !== null && seen.shell === null)) throw new Error('Такой выпуск приложение не примет: проверьте версию и имена файлов')
    }
    for (const platform of Object.keys(phones)) if (parseRelease(block, platform) === null) throw new Error('Такой APK телефон не примет')
    await this.log.append(block, { keyPair })
    return { version, total: files.length, added, shell: shells[WINDOWS], shells, phone }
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
