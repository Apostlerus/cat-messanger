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
// С 0.17.0 в этом же журнале лежат файлы и голосовые сообщения (core/attach.js): те же блоки, тот же ключ.
// Файл бывает до 2 ГБ, поэтому целиком в память он не читается: пишется и отдаётся по блокам.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const Hyperblobs = require('hyperblobs')
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const { hex, unhex, IMAGE_BLOCK } = require('./chat')
const { bearable } = require('./imagesize')
const { t } = require('./lang')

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

  // Отпечатки (hex) своих журналов в хранилище. Пока ничего не отправляли, их нет
  async logs() {
    const out = []
    for await (const discoveryKey of this.store.list(this.store.ns)) out.push(hex(discoveryKey))
    return out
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

  // Кладёт файл в свой журнал по кускам. chunks — асинхронный перебор кусков любой длины: они режутся
  // на блоки по IMAGE_BLOCK. onprogress(байт записано). Возвращает место файла, как put
  async putStream(chunks, onprogress = null) {
    const blobs = await this._own()
    const stream = blobs.createWriteStream()
    const failed = new Promise((resolve, reject) => stream.once('error', reject))
    failed.catch(() => {})
    const closed = new Promise((resolve) => stream.once('close', resolve))
    let rest = null
    let written = 0
    const write = async (block) => {
      written += block.byteLength
      if (!stream.write(block)) await Promise.race([new Promise((resolve) => stream.once('drain', resolve)), failed])
      if (onprogress !== null) onprogress(written)
    }
    try {
      for await (const chunk of chunks) {
        if (this.closed) throw new Error(t('Чат закрыт'))
        let bytes = rest === null ? b4a.from(chunk) : b4a.concat([rest, chunk])
        while (bytes.byteLength >= IMAGE_BLOCK) {
          await write(bytes.subarray(0, IMAGE_BLOCK))
          bytes = bytes.subarray(IMAGE_BLOCK)
        }
        rest = bytes.byteLength === 0 ? null : b4a.from(bytes)
      }
      if (rest !== null) await write(rest)
    } catch (err) {
      stream.destroy(err)
      await closed
      throw err
    }
    stream.end()
    await Promise.race([closed, failed])
    const id = stream.id
    return {
      core: hex(blobs.core.key),
      blockOffset: id.blockOffset,
      blockLength: id.blockLength,
      byteOffset: id.byteOffset,
      byteLength: id.byteLength
    }
  }

  // Все ли блоки по ссылке лежат на диске этого устройства
  async has(ref) {
    const core = await this._core(ref.core)
    return core.has(ref.blockOffset, ref.blockOffset + ref.blockLength)
  }

  // Блоки по ссылке с диска этого устройства, по порядку. Блока нет — ошибка: в сеть чтение не ходит
  async *blocks(ref) {
    const core = await this._core(ref.core)
    for (let i = 0; i < ref.blockLength; i++) {
      const block = await core.get(ref.blockOffset + i, { wait: false })
      if (block === null) throw new Error(t('Файл скачан не до конца'))
      yield block
    }
  }

  // Скачивает блоки по ссылке, сообщая, сколько байт уже здесь: onprogress(байт). Возвращает
  // { done, stop }: done — обещание true, когда скачано всё, и false, если загрузку остановили или чат закрыли
  async download(ref, onprogress = null) {
    const core = await this._core(ref.core)
    const start = ref.blockOffset
    const end = start + ref.blockLength
    // Сколько уже здесь: загрузка могла начаться раньше и прерваться
    let have = 0
    for (let i = start; i < end; i++) if (await core.has(i)) have += i === end - 1 ? ref.byteLength - (end - 1 - start) * IMAGE_BLOCK : IMAGE_BLOCK
    if (onprogress !== null) onprogress(have)
    const ondownload = (index, bytes) => {
      if (index < start || index >= end) return
      have += bytes
      if (onprogress !== null) onprogress(Math.min(have, ref.byteLength))
    }
    core.on('download', ondownload)
    const range = core.download({ start, end })
    this.ranges.add(range)
    let stopped = false
    // Остановленная загрузка тоже «кончается»: скачано ли всё, решает не это, а наличие блоков
    const done = range
      .done()
      .then(
        async () => !stopped && !this.closed && (await core.has(start, end)),
        () => false
      )
      .finally(() => {
        this.ranges.delete(range)
        core.off('download', ondownload)
      })
    return {
      done,
      stop: () => {
        stopped = true
        range.destroy()
      }
    }
  }

  // Читает картинку по ссылке с диска этого устройства, в сеть не ходит.
  //   { state: 'missing' }       здесь ещё не вся
  //   { state: 'bad' }           блоки здесь, но в них не то, что заявлено в ссылке
  //   { state: 'ready', bytes }
  // check(bytes) — то ли в байтах; по умолчанию — картинка того вида, что в ссылке, и не слишком большая (core/imagesize.js)
  async load(ref, check = (bytes) => sniff(bytes) === ref.mime && bearable(bytes, ref.mime)) {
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
    if (size !== ref.byteLength || !check(bytes)) return { state: 'bad' }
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
