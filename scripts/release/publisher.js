// Тот, кто выпускает: дописывает выпуск в журнал (core/releases.js) и раздаёт его.
//
// В папке dir лежит хранилище журналов. Секретного ключа в нём нет: он нужен только на время записи
// и передаётся в publish.
const Corestore = require('corestore')
const Hyperswarm = require('hyperswarm')
const path = require('path')
const fs = require('fs')
const b4a = require('b4a')
const { logManifest, parseRelease, newer, hashFile, eachChunk, blocksOf, MAX_NOTES } = require('../../core/releases')

// Столько блоков уходит в журнал за одну запись
const BATCH = 64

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
  constructor({ dir, publicKey, bootstrap = null }) {
    this.store = new Corestore(dir)
    this.publicKey = publicKey
    this.bootstrap = bootstrap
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

  // Выпускает то, что лежит в папке code. Возвращает, сколько файлов и байтов пришлось добавить
  async publish({ code, electron, notes = '', keyPair, date = Date.now() }) {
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

    const block = b4a.from(JSON.stringify({ kind: 'release', version, electron, notes, date, store, files }))
    // Теми же глазами, какими выпуск увидит приложение: то, что оно не примет, в журнал не попадёт
    if (parseRelease(block) === null) throw new Error('Такой выпуск приложение не примет: проверьте версию и имена файлов')
    await this.log.append(block, { keyPair })
    return { version, total: files.length, added }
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
    await this.swarm.join(this.log.discoveryKey, { server: true, client: true }).flushed()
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
