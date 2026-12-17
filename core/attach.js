// Файлы и голосовые сообщения (с 0.17.0).
//
// Как и картинки, их байты лежат не в базе чата, а в журнале картинок устройства (core/pictures.js):
// тот же журнал, тот же ключ шифрования, те же блоки по 64 КБ. В отличие от картинки, ссылка на них
// лежит не в виде базы, а в лишних полях записи msg, как у ответов (core/notes.js): apply её не читает,
// поэтому вид базы у всех сборок один. Сборка до 0.17.0 видит такую запись как обычное сообщение
// с понятным текстом: «📎 отчёт.pdf · 1,2 МБ» или «🎤 Голосовое сообщение · 0:12».
//
// Поля записи msg сверх text и ts:
//   file: { core, blockOffset, blockLength, byteOffset, byteLength, name, mime }, body   файл и подпись к нему
//   voice: { core, blockOffset, blockLength, byteOffset, byteLength, mime, duration, wave }, body   голосовое
// duration — длина в миллисекундах, wave — громкость по долям записи (не больше WAVE чисел от 0 до 31):
// по ним окно рисует полоску ещё до того, как запись скачана.
//
// Файл не зависит ни от Electron, ни от Node.
const { isKey } = require('./base')
const { IMAGE_BLOCK } = require('./chat')

// Самый большой файл. Больше места на диске и времени, чем блоков: блок по-прежнему 64 КБ
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024
// Файлы не больше этого скачиваются сами, как картинки; побольше — когда человек попросит
const AUTO_FILE_BYTES = 20 * 1024 * 1024
// Голосовое: не длиннее 15 минут. Opus в WebM на этой длине занимает около 4 МБ, запас — вчетверо
const MAX_VOICE_MS = 15 * 60 * 1000
const MAX_VOICE_BYTES = 16 * 1024 * 1024
const VOICE_TYPES = ['audio/webm', 'audio/ogg']
// Сколько чисел громкости в полоске голосового
const WAVE = 100
const MAX_NAME = 200

const isCount = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
// Невидимые и управляющие знаки, и те, что Windows не пускает в имя файла
const BAD_NAME = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>:"/\\|?*]/u

// Годится ли имя файла: непустое, без папок и знаков, которых не бывает в имени файла
const isName = (name) => typeof name === 'string' && name.length >= 1 && name.length <= MAX_NAME && !BAD_NAME.test(name) && name.trim() === name && !/^\.+$/.test(name)
const isMime = (mime) => typeof mime === 'string' && mime.length <= 100 && (mime === '' || /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(mime))

// Имя файла, каким его отправят: только последняя часть пути, без запрещённых знаков, не длиннее MAX_NAME
function cleanName(name) {
  const last = String(name || '').split(/[\\/]/).pop()
  let out = Array.from(last.replace(new RegExp(BAD_NAME.source, 'gu'), '_'))
  // Длинное имя режется с середины: расширение остаётся
  if (out.length > MAX_NAME) {
    const dot = last.lastIndexOf('.')
    const ext = dot > 0 && last.length - dot <= 16 ? Array.from(last.slice(dot).replace(new RegExp(BAD_NAME.source, 'gu'), '_')) : []
    out = out.slice(0, MAX_NAME - ext.length - 1).concat(['…'], ext)
  }
  const text = out.join('').replace(/[. ]+$/u, '').trim()
  return text === '' || /^\.+$/.test(text) ? 'файл' : text
}

// Место в журнале: те же правила, что у картинки (imageRef в core/chat.js)
function placeOf(ref, max) {
  const { core, blockOffset, blockLength, byteOffset, byteLength } = ref
  if (!isKey(core) || !isCount(byteLength, 1, max)) return null
  if (blockLength !== Math.ceil(byteLength / IMAGE_BLOCK)) return null
  if (!isCount(blockOffset, 0, Number.MAX_SAFE_INTEGER) || !isCount(byteOffset, 0, Number.MAX_SAFE_INTEGER)) return null
  return { core, blockOffset, blockLength, byteOffset, byteLength }
}

// Ссылка на файл только с нужными полями или null, если она составлена неверно. Записи из сети не доверяем
function fileRef(ref) {
  if (ref === null || typeof ref !== 'object') return null
  const place = placeOf(ref, MAX_FILE_BYTES)
  if (place === null || !isName(ref.name) || !isMime(ref.mime)) return null
  return { ...place, name: ref.name, mime: ref.mime }
}

function voiceRef(ref) {
  if (ref === null || typeof ref !== 'object') return null
  const place = placeOf(ref, MAX_VOICE_BYTES)
  if (place === null || !VOICE_TYPES.includes(ref.mime) || !isCount(ref.duration, 1, MAX_VOICE_MS + 5000)) return null
  const wave = ref.wave
  if (!Array.isArray(wave) || wave.length > WAVE || !wave.every((n) => isCount(n, 0, 31))) return null
  return { ...place, mime: ref.mime, duration: ref.duration, wave: wave.slice() }
}

// Что за звук, по первым байтам: WebM (EBML) или Ogg. null — ни то, ни другое
function sniffAudio(bytes) {
  if (bytes.byteLength >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm'
  if (bytes.byteLength >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'audio/ogg'
  return null
}

// Размер так, как его прочтёт человек: «12 байт», «340 КБ», «1,2 МБ», «2 ГБ»
function sizeText(bytes) {
  const units = [
    ['ГБ', 1024 * 1024 * 1024],
    ['МБ', 1024 * 1024],
    ['КБ', 1024]
  ]
  for (const [name, unit] of units) {
    if (bytes < unit) continue
    const value = bytes / unit
    const shown = value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10).replace('.', ',')
    return shown + ' ' + name
  }
  return bytes + ' байт'
}

// Длина голосового: «0:12», «14:59»
function durationText(ms) {
  const seconds = Math.max(1, Math.round(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

// Как вложение называют в одну строку: в кавычках ответа, в списке чатов, в тексте для старых сборок
const fileLabel = (file) => '📎 ' + file.name
const VOICE_LABEL = '🎤 Голосовое сообщение'

// Текст записи для сборок до 0.17.0
const fileText = (file) => fileLabel(file) + ' · ' + sizeText(file.byteLength)
const voiceText = (voice) => VOICE_LABEL + ' · ' + durationText(voice.duration)

module.exports = {
  MAX_FILE_BYTES,
  AUTO_FILE_BYTES,
  MAX_VOICE_MS,
  MAX_VOICE_BYTES,
  VOICE_TYPES,
  WAVE,
  MAX_NAME,
  cleanName,
  isName,
  isMime,
  fileRef,
  voiceRef,
  sniffAudio,
  sizeText,
  durationText,
  fileLabel,
  VOICE_LABEL,
  fileText,
  voiceText
}
