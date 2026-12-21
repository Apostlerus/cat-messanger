import jsQR from 'jsqr'
import { restoreQr } from './encode'

// Сколько точек по большей стороне оставлять картинке перед поиском кода: крупнее — медленнее, а код не читается лучше
const MAX_SIDE = 1600

// Ищет QR-код в кадре. null — кода нет или он не читается
export function readQr(frame: ImageData): string | null {
  const found = jsQR(frame.data, frame.width, frame.height, { inversionAttempts: 'attemptBoth' })
  return found === null || found.data.trim() === '' ? null : restoreQr(found.data)
}

// Кадр из картинки, видео или холста, уменьшенный до max точек по большей стороне
export function frameOf(source: CanvasImageSource, width: number, height: number, max = MAX_SIDE): ImageData | null {
  if (width === 0 || height === 0) return null
  const k = Math.min(1, max / Math.max(width, height))
  const w = Math.round(width * k)
  const h = Math.round(height * k)
  const canvas = new OffscreenCanvas(w, h)
  const g = canvas.getContext('2d', { willReadFrequently: true })
  if (g === null) return null
  // Под картинкой с прозрачным фоном — белый лист: иначе тёмный код на прозрачном превратится в чёрный на чёрном
  g.fillStyle = 'white'
  g.fillRect(0, 0, w, h)
  g.drawImage(source, 0, 0, w, h)
  return g.getImageData(0, 0, w, h)
}

// Ищет QR-код на картинке: файл, снимок экрана из буфера. null — кода не нашлось
export async function readQrFile(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file)
  try {
    const frame = frameOf(bitmap, bitmap.width, bitmap.height)
    return frame === null ? null : readQr(frame)
  } finally {
    bitmap.close()
  }
}
