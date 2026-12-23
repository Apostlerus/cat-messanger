// Сколько точек в картинке, по её же байтам. Окну картинку показывать, а маленький файл может назвать себя
// картинкой в 30 000 точек по стороне: окно на компьютере такую раскладывает в гигабайты, а телефон падает, если
// рисунок больше 100 МБ (Android, RecordingCanvas). Поэтому чужую картинку, в которой точек больше MAX_PIXELS, Kot
// не показывает вовсе, а свою такую не отправляет.
//
// Читаются только заголовки: PNG (IHDR), GIF (экран и каждый кадр: Chromium растягивает картинку под кадр больше
// экрана), JPEG (первый SOF, тем же путём, что libjpeg-turbo: мусор между метками пропускается) и WebP (VP8, VP8L,
// VP8X). Что разобрать не вышло, то не картинка.
//
// Файл не зависит ни от Electron, ни от Node: он работает и в Node 22, и в Bare.

// 4096 × 4096. Своё окно картинку уменьшает до 2048 по длинной стороне, а GIF такого размера не бывает
const { t } = require('./lang')

const MAX_PIXELS = 4096 * 4096

const u16be = (b, i) => (b[i] << 8) | b[i + 1]
const u16le = (b, i) => b[i] | (b[i + 1] << 8)
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)
const u32be = (b, i) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3])
const at = (b, i, list) => b.byteLength >= i + list.length && list.every((byte, k) => b[i + k] === byte)
const text = (b, i, word) => at(b, i, [...word].map((ch) => ch.charCodeAt(0)))

function png(b) {
  if (b.byteLength < 24 || !text(b, 12, 'IHDR')) return null
  return { width: u32be(b, 16), height: u32be(b, 20) }
}

function gif(b) {
  if (b.byteLength < 13) return null
  let width = u16le(b, 6)
  let height = u16le(b, 8)
  let i = 13
  if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 0x07) + 1)) // общая палитра
  const blocks = () => {
    while (i < b.byteLength && b[i] !== 0) i += b[i] + 1
    i += 1
  }
  while (i < b.byteLength) {
    const kind = b[i]
    if (kind === 0x3b) break // конец
    if (kind === 0x21) {
      i += 2
      blocks()
    } else if (kind === 0x2c) {
      if (i + 10 > b.byteLength) break
      width = Math.max(width, u16le(b, i + 1) + u16le(b, i + 5))
      height = Math.max(height, u16le(b, i + 3) + u16le(b, i + 7))
      const flags = b[i + 9]
      i += 10
      if (flags & 0x80) i += 3 * (1 << ((flags & 0x07) + 1))
      i += 1 // размер кода LZW
      blocks()
    } else break // дальше мусор: декодер на нём остановится
  }
  return { width, height }
}

// Метки JPEG с размерами: SOF0–SOF15, кроме DHT (C4), JPG (C8) и DAC (CC)
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function jpeg(b) {
  let i = 2
  for (;;) {
    // next_marker в libjpeg: всё до 0xFF пропускается, подряд идущие 0xFF тоже
    while (i < b.byteLength && b[i] !== 0xff) i++
    while (i < b.byteLength && b[i] === 0xff) i++
    if (i >= b.byteLength) return null
    const marker = b[i++]
    if (marker === 0x00) continue
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue // без длины
    if (marker === 0xd8 || marker === 0xd9 || marker === 0xda) return null // размеров до данных так и не было
    if (i + 2 > b.byteLength) return null
    const length = u16be(b, i)
    if (length < 2) return null
    if (SOF.has(marker)) {
      if (i + 7 > b.byteLength) return null
      return { width: u16be(b, i + 5), height: u16be(b, i + 3) }
    }
    i += length
  }
}

function webp(b) {
  if (b.byteLength < 30) return null
  if (text(b, 12, 'VP8X')) return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 }
  if (text(b, 12, 'VP8L')) {
    if (b[20] !== 0x2f) return null
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (text(b, 12, 'VP8 ')) {
    if (!at(b, 23, [0x9d, 0x01, 0x2a])) return null
    return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
  }
  return null
}

const READERS = { 'image/png': png, 'image/gif': gif, 'image/jpeg': jpeg, 'image/webp': webp }

// Размеры картинки вида mime: { width, height } или null — не разобрать
function sizeOf(bytes, mime) {
  const read = READERS[mime]
  if (read === undefined) return null
  try {
    const size = read(bytes)
    if (size === null || !(size.width > 0) || !(size.height > 0)) return null
    return size
  } catch {
    return null
  }
}

// Можно ли такую картинку показывать
function bearable(bytes, mime) {
  const size = sizeOf(bytes, mime)
  return size !== null && size.width * size.height <= MAX_PIXELS
}

// Своя картинка перед отправкой: ошибка с объяснением, если её нельзя посылать
function checkOwn(bytes, mime) {
  const size = sizeOf(bytes, mime)
  if (size === null) throw new Error(t('Не получается прочесть размеры картинки: файл испорчен или это не картинка'))
  if (size.width * size.height > MAX_PIXELS) throw new Error(t('В картинке слишком много точек: больше 4096 × 4096. Уменьшите её'))
}

module.exports = { sizeOf, bearable, checkOwn, MAX_PIXELS }
