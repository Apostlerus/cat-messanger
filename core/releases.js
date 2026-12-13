// Выпуск приложения: что о нём записано и как это проверить. Общая часть для того, кто выпускает
// (scripts/release/publisher.js), и для того, кто получает (core/updates.js).
//
// Выпуски лежат в журнале Hypercore. Писать в него может только владелец ключа выпуска: подпись каждой
// записи проверяет сам Hypercore, а адрес журнала выведен из открытого ключа и записан в package.json
// (releaseKey). Чужую запись приложение не примет, от кого бы она ни пришла.
//
// Первая запись журнала — { kind: 'start' }, дальше по записи на выпуск:
//   kind      'release'
//   version   три числа через точку
//   electron  версия Electron, под которую он собран
//   notes     что нового, для человека; может быть пустой строкой
//   date      когда выпущен, мс
//   store     ключ журнала, в котором лежат файлы
//   files     [{ path, size, hash, at }]: путь от корня кода, размер, отпечаток, первый блок в журнале
//
// Файлы режутся на блоки так же, как картинки. Файл, не изменившийся с прошлого выпуска, второй раз
// в журнал не кладётся: новая запись показывает на прежнее место.
const Hypercore = require('hypercore')
const sodium = require('sodium-universal')
const b4a = require('b4a')
const fs = require('fs')

const FILE_BLOCK = 64 * 1024
const MAX_FILES = 20000
const MAX_FILE = 512 * 1024 * 1024
const MAX_NOTES = 500

const HEX = /^[0-9a-f]{64}$/
const VERSION = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/
const isCount = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max
const blocksOf = (size) => Math.ceil(size / FILE_BLOCK)

// Кому принадлежит журнал выпусков. Из этого выводится его адрес
const logManifest = (publicKey) => ({ version: 1, signers: [{ publicKey }] })
const logKey = (publicKey) => Hypercore.key(logManifest(publicKey))

// Новее ли версия a, чем b. Неверно записанная версия не новее никакой
function newer(a, b) {
  const left = VERSION.exec(a)
  const right = VERSION.exec(b)
  if (left === null || right === null) return false
  for (let i = 1; i <= 3; i++) {
    if (Number(left[i]) !== Number(right[i])) return Number(left[i]) > Number(right[i])
  }
  return false
}

// Путь внутри папки кода: части через «/», без выхода наружу и без знаков, которых не бывает в именах Windows
function isInnerPath(file) {
  if (typeof file !== 'string' || file.length === 0 || file.length > 400) return false
  return file.split('/').every((part) => part !== '' && !/[\\:*?"<>|\0-\x1f]/.test(part) && !/[. ]$/.test(part))
}

// Запись журнала как выпуск. null — это не выпуск или он записан неверно: ставить такой нельзя
function parseRelease(block) {
  let data = null
  try {
    data = JSON.parse(b4a.toString(block))
  } catch {}
  if (data === null || typeof data !== 'object' || data.kind !== 'release') return null
  const { version, electron, notes, date, store, files } = data
  if (!VERSION.test(version) || typeof electron !== 'string' || !HEX.test(store)) return null
  if (typeof notes !== 'string' || notes.length > MAX_NOTES || !isCount(date, Number.MAX_SAFE_INTEGER)) return null
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) return null
  const seen = new Set()
  for (const file of files) {
    if (file === null || typeof file !== 'object' || !isInnerPath(file.path) || seen.has(file.path.toLowerCase())) return null
    if (!isCount(file.size, MAX_FILE) || !HEX.test(file.hash) || !isCount(file.at, Number.MAX_SAFE_INTEGER)) return null
    seen.add(file.path.toLowerCase())
  }
  // По package.json запускатель узнаёт, что запускать: без него выпуск не запустится
  if (!seen.has('package.json')) return null
  return { version, electron, notes, date, store, files }
}

// Отпечаток файла, который приходит кусками
class Digest {
  constructor() {
    this.state = b4a.alloc(sodium.crypto_generichash_STATEBYTES)
    sodium.crypto_generichash_init(this.state, null, 32)
  }

  update(chunk) {
    sodium.crypto_generichash_update(this.state, chunk)
  }

  final() {
    const out = b4a.alloc(32)
    sodium.crypto_generichash_final(this.state, out)
    return b4a.toString(out, 'hex')
  }
}

// Файл с диска кусками по блоку
async function eachChunk(file, onchunk) {
  const handle = await fs.promises.open(file, 'r')
  try {
    for (;;) {
      const chunk = b4a.allocUnsafeSlow(FILE_BLOCK)
      let size = 0
      while (size < FILE_BLOCK) {
        const { bytesRead } = await handle.read(chunk, size, FILE_BLOCK - size)
        if (bytesRead === 0) break
        size += bytesRead
      }
      if (size > 0) await onchunk(chunk.subarray(0, size))
      if (size < FILE_BLOCK) return
    }
  } finally {
    await handle.close()
  }
}

async function hashFile(file) {
  const digest = new Digest()
  await eachChunk(file, (chunk) => digest.update(chunk))
  return digest.final()
}

module.exports = { logManifest, logKey, newer, isInnerPath, parseRelease, Digest, eachChunk, hashFile, blocksOf, FILE_BLOCK, MAX_NOTES }
