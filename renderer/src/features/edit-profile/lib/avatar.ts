// Аватарка из выбранного файла.
//
// Хранит и раздаёт аватарки ядро (core/profiles.js). Окно открывает картинку, даёт выбрать квадрат и готовит её:
// неподвижную вырезает и пережимает в квадрат 512 точек, а анимацию (GIF, анимированный WebP) оставляет
// как есть и передаёт вместе с квадратом: перерисовка оставила бы от неё один кадр
import { type AvatarUpload } from '@/entities/viewer'
import { t } from '@/shared/lang'

export const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'
const TYPES = ACCEPT.split(',')

// Файл больше этого окно даже не открывает
const MAX_SOURCE = 64 * 1024 * 1024
// Столько принимает ядро (core/profiles.js, MAX_AVATAR). Анимация больше — останется первый кадр
const MAX_ANIMATION = 2 * 1024 * 1024
// Сторона неподвижной аватарки, в точках
const SIDE = 512
const QUALITY = 0.9

const FAILED = t('Картинку не удалось обработать')

// Открытая картинка: из неё выбирают квадрат
export interface AvatarSource {
  file: File
  // Адрес картинки для предпросмотра; освобождается через closeAvatar
  url: string
  width: number
  height: number
  // Анимация пойдёт как есть
  animated: boolean
  // Анимация оказалась больше 2 МБ: останется только первый кадр
  flattened: boolean
}

// Квадрат картинки в её точках
export interface Square {
  x: number
  y: number
  side: number
}

// Анимированный ли WebP: в заголовке VP8X поднят флажок анимации
async function animatedWebp(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 21).arrayBuffer())
  const text = (from: number, to: number) => String.fromCharCode(...head.slice(from, to))
  return head.length === 21 && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP' && text(12, 16) === 'VP8X' && (head[20] & 0x02) !== 0
}

export async function openAvatar(file: File): Promise<AvatarSource> {
  if (!TYPES.includes(file.type)) throw new Error(t('Это не картинка. Подходят JPEG, PNG, WebP и GIF'))
  if (file.size > MAX_SOURCE) throw new Error(t('Файл больше 64 МБ: такую картинку аватаркой не поставить'))
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(t('Файл не открывается как картинка'))
  }
  const { width, height } = bitmap
  bitmap.close()
  // GIF идёт как есть всегда: неподвижный GIF от этого не хуже
  const moving = file.type === 'image/gif' || (file.type === 'image/webp' && (await animatedWebp(file)))
  const animated = moving && file.size <= MAX_ANIMATION
  return { file, url: URL.createObjectURL(file), width, height, animated, flattened: moving && !animated }
}

export const closeAvatar = (source: AvatarSource) => URL.revokeObjectURL(source.url)

const encode = (canvas: HTMLCanvasElement, mime: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob === null ? reject(new Error(FAILED)) : resolve(blob)), mime, quality)
  })

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      resolve(url.slice(url.indexOf(',') + 1))
    }
    reader.onerror = () => reject(new Error(t('Файл не удалось прочитать')))
    reader.readAsDataURL(blob)
  })

// Готовит аватарку к передаче ядру. Перерисовка заодно убирает из снимка сведения камеры: место, время, модель
export async function bakeAvatar(source: AvatarSource, square: Square): Promise<AvatarUpload> {
  if (source.animated) {
    return { data: await toBase64(source.file), mime: source.file.type, width: source.width, height: source.height, crop: square }
  }
  const bitmap = await createImageBitmap(source.file)
  try {
    const side = Math.min(SIDE, square.side)
    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = side
    const context = canvas.getContext('2d')
    if (context === null) throw new Error(FAILED)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, square.x, square.y, square.side, square.side, 0, 0, side, side)
    // WebP хранит прозрачность. Если его не сделать, JPEG на белом листе
    let blob = await encode(canvas, 'image/webp', QUALITY)
    if (blob.type !== 'image/webp') {
      context.globalCompositeOperation = 'destination-over'
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, side, side)
      blob = await encode(canvas, 'image/jpeg', QUALITY)
    }
    return { data: await toBase64(blob), mime: blob.type, width: side, height: side, crop: null }
  } finally {
    bitmap.close()
  }
}

// Квадрат, который видно в кружке: zoom 1 — вся короткая сторона, center — его середина в точках картинки
export function squareOf(source: { width: number; height: number }, zoom: number, center: { x: number; y: number }): Square {
  const side = Math.max(1, Math.min(source.width, source.height, Math.round(Math.min(source.width, source.height) / zoom)))
  const clamp = (value: number, max: number) => Math.min(Math.max(0, Math.round(value - side / 2)), max - side)
  return { x: clamp(center.x, source.width), y: clamp(center.y, source.height), side }
}
