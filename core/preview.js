// Превью ссылки в сообщении (с 0.26.0): заголовок страницы, её описание и маленькая картинка.
//
// Страницу один раз загружает Kot отправителя (electron/previews.js), и всё, что он на ней нашёл, уходит внутри
// сообщения. Получатель к сайту не обращается: сайт не узнает ни кто он, ни что сообщение прочитали.
//
// Превью составляет программа отправителя, а она бывает переделанной, поэтому верить ему можно не больше, чем
// тексту сообщения. Отсюда правила:
//   - url — та самая ссылка из текста, буква в букву. Превью чужого адреса к сообщению не приложить;
//   - название сайта в превью не передаётся: окно пишет адрес, взятый из самой ссылки;
//   - картинка — только JPEG, небольшой по весу и по числу точек.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.
const b4a = require('b4a')
const { sizeOf } = require('./imagesize')

const MAX_URL = 2048
const MAX_TITLE = 200
const MAX_TEXT = 400
// Картинка лежит в самой записи журнала, поэтому маленькая. Окно и телефон готовят её под этот предел
const MAX_IMAGE_BYTES = 48 * 1024
const MAX_IMAGE_SIDE = 1024

// Невидимые знаки и знаки, которые меняют направление письма: ими один адрес выдают за другой
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g
const isUrl = (url) => typeof url === 'string' && url.length >= 4 && url.length <= MAX_URL && !/[\s<>"]/.test(url) && url.search(HIDDEN) === -1

// Строка для показа: в одну строку, без невидимых знаков, не длиннее max и без половины суррогатной пары на конце
function line(text, max) {
  if (typeof text !== 'string') return ''
  const clean = text.slice(0, max * 4).replace(/\s+/g, ' ').replace(HIDDEN, '').trim()
  if (clean.length <= max) return clean
  const code = clean.charCodeAt(max - 2)
  return clean.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 2 : max - 1).trimEnd() + '…'
}

// Картинка: { data, width, height }, data — JPEG строкой base64. Размеры берутся из самих байтов. null — не годится
function imageOf(image) {
  if (image === null || typeof image !== 'object' || typeof image.data !== 'string') return null
  if (image.data.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return null
  let bytes
  try {
    bytes = b4a.from(image.data, 'base64')
  } catch {
    return null
  }
  if (bytes.byteLength < 4 || bytes.byteLength > MAX_IMAGE_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null
  const size = sizeOf(bytes, 'image/jpeg')
  if (size === null || size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE) return null
  return { data: b4a.toString(bytes, 'base64'), width: size.width, height: size.height }
}

// Превью ссылки из текста body: { url, title, text, image } или null, если показывать нечего или оно составлено неверно.
// Негодная картинка превью не отменяет: оно остаётся без неё
function previewRef(value, body) {
  if (value === null || typeof value !== 'object' || !isUrl(value.url) || !body.includes(value.url)) return null
  const image = value.image === undefined ? null : imageOf(value.image)
  const title = line(value.title, MAX_TITLE)
  const text = line(value.text, MAX_TEXT)
  if (title === '' && image === null) return null
  return { url: value.url, title, text, image }
}

module.exports = { previewRef, line, MAX_URL, MAX_TITLE, MAX_TEXT, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE }
