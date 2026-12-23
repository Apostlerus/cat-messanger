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
//   electron  самая ранняя версия Electron, в которой этот код работает
//   shell     сам Electron (с 0.23.0), если он новее названного выше: { version, files }. Сборки до 0.23.0
//             этого поля не знают и берут один код: он работает и в их Electron
//   notes     что нового, для человека; может быть пустой строкой
//   notesEn   то же по-английски (с 0.27.0), может не быть. Сборки до 0.27.0 его пропускают и показывают notes
//   date      когда выпущен, мс
//   store     ключ журнала, в котором лежат файлы
//   files     [{ path, size, hash, at }]: путь от корня кода, размер, отпечаток, первый блок в журнале
//   others    то же для других систем (с 0.24.0): { 'linux-x64': { electron, shell, without, files } }
//             и для телефонов (с 0.26.0): { 'android-arm64': { version, notes, notesEn, date, files } }
//
// electron, shell и files верхнего уровня — для Windows. Код почти весь общий, поэтому у другой системы записана только
// разница: without — каких файлов из общего списка в ней нет, files — какие есть только в ней или другие.
// Сборки для Windows до 0.24.0 поля others не знают и берут своё, как раньше.
//
// У телефона files — это APK по кускам (core/apk.js), подряд: [{ size, hash, at }]. Версия, слова о ней и дата у него
// свои: компьютеры можно обновить и без телефона, и тогда новая запись повторяет прежний APK — его ещё не все забрали.
//
// Файлы режутся на блоки так же, как картинки. Файл, не изменившийся с прошлого выпуска, второй раз
// в журнал не кладётся: новая запись показывает на прежнее место.
//
// Файлы Electron лежат в том же журнале сжатыми (Brotli): так их около 130 МБ вместо 360. У них есть ещё два поля:
// blocks — сколько блоков занимает сжатый файл, bytes — сколько в нём байтов. Размер и отпечаток — у несжатого.
//
// Запасной ключ (с 0.23.0). Его адрес тоже записан в package.json (reserveKey). Выпускать версии он не может:
// в его журнале бывает одна запись — { kind: 'key', releaseKey, date }, «с этих пор верьте вот этому ключу
// выпуска, а прежнему не верьте». Нужен он, если основной ключ потерян или украден.
const Hypercore = require('hypercore')
const sodium = require('sodium-universal')
const b4a = require('b4a')
const fs = require('fs')

const FILE_BLOCK = 64 * 1024
const MAX_FILES = 20000
const MAX_FILE = 512 * 1024 * 1024
const MAX_NOTES = 500
const MAX_SHELL_FILES = 1000
const WINDOWS = 'win32-x64'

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

// Работает ли код выпуска в этом Electron: в том, под который собран, в самом раннем и во всех между ними
function fits(release, electron) {
  if (electron === release.electron) return true
  return release.shell !== null && newer(electron, release.electron) && !newer(electron, release.shell.version)
}

// Путь внутри папки кода: части через «/», без выхода наружу и без знаков, которых не бывает в именах Windows
function isInnerPath(file) {
  if (typeof file !== 'string' || file.length === 0 || file.length > 400) return false
  return file.split('/').every((part) => part !== '' && !/[\\:*?"<>|\0-\x1f]/.test(part) && !/[. ]$/.test(part))
}

// Запись журнала как выпуск для системы platform («система-процессор»). null — это не выпуск, он записан неверно
// или для этой системы в нём ничего нет: ставить такой нельзя
function parseRelease(block, platform = WINDOWS) {
  let data = null
  try {
    data = JSON.parse(b4a.toString(block))
  } catch {}
  if (data === null || typeof data !== 'object' || data.kind !== 'release') return null
  if (isPhone(platform)) return parseApk(data, platform)
  const { version, notes, date, store } = data
  const own = platform === WINDOWS ? data : forPlatform(data, platform)
  if (own === null) return null
  const { electron, files } = own
  if (!isAbout(data) || typeof electron !== 'string' || !HEX.test(store)) return null
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) return null
  const seen = new Set()
  for (const file of files) {
    if (file === null || typeof file !== 'object' || !isInnerPath(file.path) || seen.has(file.path.toLowerCase())) return null
    if (!isStored(file)) return null
    seen.add(file.path.toLowerCase())
  }
  // По package.json запускатель узнаёт, что запускать: без него выпуск не запустится
  if (!seen.has('package.json')) return null
  return { version, electron, notes, notesEn: englishOf(data), date, store, files, shell: parseShell(own.shell) }
}

const isPhone = (platform) => platform.startsWith('android-')
const isAbout = ({ version, notes, date }) => VERSION.test(version) && typeof notes === 'string' && notes.length <= MAX_NOTES && isCount(date, Number.MAX_SAFE_INTEGER)
// Без перевода или с негодным переводом выпуск остаётся выпуском: слова будут русские
const englishOf = ({ notesEn }) => (typeof notesEn === 'string' && notesEn.length <= MAX_NOTES ? notesEn : '')
const isStored = ({ size, hash, at }) => isCount(size, MAX_FILE) && HEX.test(hash) && isCount(at, Number.MAX_SAFE_INTEGER)

function otherOf({ others }, platform) {
  const other = others !== undefined && others !== null && typeof others === 'object' && Object.hasOwn(others, platform) ? others[platform] : null
  return typeof other === 'object' ? other : null
}

// APK в записи о выпуске
function parseApk(data, platform) {
  const own = otherOf(data, platform)
  if (own === null || !isAbout(own) || !HEX.test(data.store)) return null
  const { version, notes, date, files } = own
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) return null
  if (!files.every((piece) => piece !== null && typeof piece === 'object' && isStored(piece) && piece.size > 0)) return null
  if (files.reduce((sum, { size }) => sum + size, 0) > MAX_FILE) return null
  return { version, electron: null, notes, notesEn: englishOf(own), date, store: data.store, files, shell: null }
}

// Для каких телефонов в записи что-то есть
function phonesIn(block) {
  try {
    const { others } = JSON.parse(b4a.toString(block))
    return Object.keys(others).filter((platform) => isPhone(platform) && parseRelease(block, platform) !== null)
  } catch {
    return []
  }
}

// Что в записи лежит для другой системы, с полным списком файлов кода
function forPlatform(data, platform) {
  const other = otherOf(data, platform)
  if (other === null || !Array.isArray(data.files) || !Array.isArray(other.without) || !Array.isArray(other.files)) return null
  const without = new Set(other.without)
  return { electron: other.electron, shell: other.shell, files: [...data.files.filter((file) => file === null || !without.has(file.path)), ...other.files] }
}

// Electron в записи о выпуске. null — его там нет или он записан неверно: такой не ставим, а код — как обычно
function parseShell(shell) {
  if (shell === null || typeof shell !== 'object' || !VERSION.test(shell.version)) return null
  const { version, files } = shell
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_SHELL_FILES) return null
  const seen = new Set()
  for (const file of files) {
    if (file === null || typeof file !== 'object' || !isInnerPath(file.path) || seen.has(file.path.toLowerCase())) return null
    // В resources лежит сам Kot: файлы Electron туда попасть не должны
    if (file.path.toLowerCase().split('/')[0] === 'resources') return null
    if (!isStored(file)) return null
    if (!isCount(file.blocks, blocksOf(MAX_FILE)) || !isCount(file.bytes, MAX_FILE)) return null
    seen.add(file.path.toLowerCase())
  }
  // По файлу version видно, какой Electron лежит в папке
  if (!seen.has('version')) return null
  return { version, files }
}

// Запись запасного ключа: адрес журнала, которому верить вместо прежнего. null — это не она
function parseSwitch(block) {
  try {
    const { kind, releaseKey } = JSON.parse(b4a.toString(block))
    return kind === 'key' && HEX.test(releaseKey) ? releaseKey : null
  } catch {
    return null
  }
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

// Файл с диска кусками по блоку: весь или length байтов с места start
async function eachChunk(file, onchunk, start = 0, length = Infinity) {
  const handle = await fs.promises.open(file, 'r')
  try {
    for (let at = start; at < start + length; ) {
      const want = Math.min(FILE_BLOCK, start + length - at)
      const chunk = b4a.allocUnsafeSlow(want)
      let size = 0
      while (size < want) {
        const { bytesRead } = await handle.read(chunk, size, want - size, at + size)
        if (bytesRead === 0) break
        size += bytesRead
      }
      if (size > 0) await onchunk(chunk.subarray(0, size))
      if (size < want) return
      at += size
    }
  } finally {
    await handle.close()
  }
}

async function hashPart(file, start, length) {
  const digest = new Digest()
  await eachChunk(file, (chunk) => digest.update(chunk), start, length)
  return digest.final()
}
const hashFile = (file) => hashPart(file, 0, Infinity)

module.exports = { logManifest, logKey, newer, fits, isInnerPath, parseRelease, phonesIn, parseSwitch, Digest, eachChunk, hashFile, hashPart, blocksOf, FILE_BLOCK, MAX_NOTES, WINDOWS }
