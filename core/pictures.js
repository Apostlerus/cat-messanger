// Картинки чата: их байты лежат не в базе чата, а в отдельных журналах Hypercore.
//
// У каждого устройства в каждом чате свой журнал картинок: в него устройство дописывает то, что
// отправляет. Картинка режется на блоки (модуль hyperblobs), а в сообщении стоит ссылка: ключ журнала
// и место в нём (core/chat.js, imageRef). По ссылке любое устройство чата открывает журнал автора
// и скачивает нужные блоки.
//
// Отдельной сети для картинок нет. Журналы идут по тем же соединениям, что и база чата: хранилище
// (Corestore) отдаёт любой свой журнал тому, кто знает его ключ. Поэтому картинку отдаст и не автор,
// а любое устройство, которое её уже скачало.
//
// Блоки зашифрованы ключом, выведенным из ключа шифрования чата: кто может читать чат,
// тот может читать и его картинки, а на диске и в сети открытых байтов нет.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const Hyperblobs = require('hyperblobs')
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const { hex, unhex, IMAGE_BLOCK } = require('./chat')

const SIGNATURES = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['image/gif', [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]], // GIF87a
  ['image/gif', [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]] // GIF89a
]

// Что это за картинка, по первым байтам. null — не картинка из тех, что принимаются.
// Вид, названный отправителем, сверяется с этим: окну не попадут байты, выданные за картинку
function sniff(bytes) {
  for (const [mime, signature] of SIGNATURES) {
    if (bytes.byteLength >= signature.length && signature.every((byte, i) => bytes[i] === byte)) return mime
  }
  return null
}

class Pictures {
  // store          пространство имён хранилища под картинки этого чата
  // encryptionKey  ключ шифрования чата
  constructor(store, encryptionKey) {
    this.store = store
    // Строка 'messenger-p2p/pictures' — часть формата, а не название приложения. Из неё выводится ключ
    // шифрования картинок: заменить её — и картинки в уже существующих чатах перестанут читаться
    this.encryption = { key: crypto.hash(b4a.concat([b4a.from('messenger-p2p/pictures'), encryptionKey])) }
    this.own = null // свой журнал; заводится при первой отправленной картинке
    this.cores = new Map() // открытые журналы: ключ (hex) -> обещание журнала
    this.ranges = new Set() // идущие загрузки
    this.closed = false
  }

  _own() {
    if (this.own === null) {
      const core = this.store.get({ name: 'own', encryption: this.encryption })
      this.own = core.ready().then(() => new Hyperblobs(core, { blockSize: IMAGE_BLOCK }))
    }
    return this.own
  }

  _core(key) {
    let opening = this.cores.get(key)
    if (opening === undefined) {
      const core = this.store.get({ key: unhex(key), encryption: this.encryption })
      opening = core.ready().then(() => core)
      this.cores.set(key, opening)
    }
    return opening
  }

  // Кладёт картинку в свой журнал. Возвращает её место: поля ссылки, кроме вида и размеров в точках
  async put(bytes) {
    const blobs = await this._own()
    const id = await blobs.put(bytes)
    return {
      core: hex(blobs.core.key),
      blockOffset: id.blockOffset,
      blockLength: id.blockLength,
      byteOffset: id.byteOffset,
      byteLength: id.byteLength
    }
  }

  // Читает картинку по ссылке с диска этого устройства, в сеть не ходит.
  //   { state: 'missing' }       здесь ещё не вся
  //   { state: 'bad' }           блоки здесь, но в них не то, что заявлено в ссылке
  //   { state: 'ready', bytes }
  async load(ref) {
    const core = await this._core(ref.core)
    const blocks = []
    let size = 0
    for (let i = 0; i < ref.blockLength; i++) {
      const block = await core.get(ref.blockOffset + i, { wait: false })
      if (block === null) return { state: 'missing' }
      size += block.byteLength
      blocks.push(block)
    }
    const bytes = blocks.length === 1 ? blocks[0] : b4a.concat(blocks)
    if (size !== ref.byteLength || sniff(bytes) !== ref.mime) return { state: 'bad' }
    return { state: 'ready', bytes }
  }

  // Скачивает блоки картинки и ждёт, пока придут все. Ждать можно долго: пока в сети не появится
  // устройство, у которого картинка есть. Возвращает то же, что load, или null, если чат закрыли
  async fetch(ref) {
    const core = await this._core(ref.core)
    if (this.closed) return null
    const range = core.download({ start: ref.blockOffset, end: ref.blockOffset + ref.blockLength })
    this.ranges.add(range)
    try {
      await range.done()
    } catch {
      return null
    } finally {
      this.ranges.delete(range)
    }
    return this.closed ? null : this.load(ref)
  }

  async close() {
    this.closed = true
    for (const range of this.ranges) range.destroy()
    const opened = [...this.cores.values()]
    if (this.own !== null) opened.push(this.own.then((blobs) => blobs.core))
    for (const opening of opened) {
      try {
        await (await opening).close()
      } catch {}
    }
    await this.store.close().catch(() => {})
  }
}

module.exports = { Pictures, sniff }
