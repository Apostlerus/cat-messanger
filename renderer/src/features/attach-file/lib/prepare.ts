// Подготовка выбранного файла к отправке.
//
// Хранит и передаёт картинки ядро (core/pictures.js). Окно делает то, чего ядро не умеет:
// открывает картинку, узнаёт её размеры в точках и при необходимости уменьшает.
import { type PictureDraft } from '@/entities/message'
import { t } from '@/shared/lang'

// Какие файлы можно выбрать. WebP принимается, но уходит уже как JPEG
export const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'
const TYPES = ACCEPT.split(',')

// Столько принимает ядро (core/chat.js, MAX_IMAGE_BYTES)
const MAX_BYTES = 8 * 1024 * 1024
// Файл больше этого окно даже не открывает
const MAX_SOURCE = 64 * 1024 * 1024
// Длинная сторона после уменьшения, в точках
const MAX_SIDE = 2048
// PNG крупнее этого уходит как JPEG: так отправляются снимки с камеры, сохранённые в PNG
const PNG_LIMIT = 2 * 1024 * 1024
const JPEG_QUALITY = 0.85

// Картинка, подготовленная к отправке
export interface PreparedPicture extends PictureDraft {
  // Размер в байтах после подготовки
  size: number
  // Адрес data: для предпросмотра
  url: string
  // Картинку пришлось уменьшить
  reduced: boolean
}

const FAILED = t('Картинку не удалось обработать')

function draw(bitmap: ImageBitmap, width: number, height: number, background: string | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context === null) throw new Error(FAILED)
  // У JPEG прозрачности нет: под прозрачные места кладётся белый лист
  if (background !== null) {
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
  }
  context.drawImage(bitmap, 0, 0, width, height)
  return canvas
}

const encode = (canvas: HTMLCanvasElement, mime: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob === null ? reject(new Error(FAILED)) : resolve(blob)), mime, quality)
  })

// Байты строкой base64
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

// Готовит выбранный файл к отправке.
//
// Всё, кроме GIF, перерисовывается заново. Заодно из файла уходят сведения, которые камера
// и телефон пишут внутрь снимка: место съёмки, модель, время. Слишком большая картинка
// при этом уменьшается. GIF идёт как есть: от перерисовки остался бы один кадр
export async function preparePicture(file: File): Promise<PreparedPicture> {
  if (!TYPES.includes(file.type)) throw new Error(t('Это не картинка. Подходят JPEG, PNG, WebP и GIF'))
  if (file.size > MAX_SOURCE) throw new Error(t('Файл больше 64 МБ: такие картинки не отправляются'))

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(t('Файл не открывается как картинка'))
  }

  try {
    let blob: Blob
    let width = bitmap.width
    let height = bitmap.height
    let reduced = false

    if (file.type === 'image/gif') {
      if (file.size > MAX_BYTES) throw new Error(t('GIF больше 8 МБ не отправляется'))
      blob = file
    } else {
      const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
      reduced = scale < 1
      width = Math.max(1, Math.round(width * scale))
      height = Math.max(1, Math.round(height * scale))
      // PNG остаётся PNG, пока он невелик: у снимков экрана так сохраняются чёткость и прозрачность
      const png = file.type === 'image/png' ? await encode(draw(bitmap, width, height, null), 'image/png') : null
      blob = png !== null && png.size <= PNG_LIMIT ? png : await encode(draw(bitmap, width, height, '#ffffff'), 'image/jpeg', JPEG_QUALITY)
    }

    if (blob.size > MAX_BYTES) throw new Error(t('Картинка и после сжатия больше 8 МБ'))
    const mime = blob.type
    const data = await toBase64(blob)
    return { data, mime, width, height, size: blob.size, url: 'data:' + mime + ';base64,' + data, reduced }
  } finally {
    bitmap.close()
  }
}

// Байты файла строкой base64: так небольшой файл без места на диске уходит ядру
export const fileToBase64 = (file: Blob) => toBase64(file)

// Картинка ли это, которую окно умеет подготовить
export const isPicture = (file: File) => TYPES.includes(file.type)

// Файл из буфера обмена: снимок экрана или файл, скопированный в Проводнике. Картинка — первой. null — файла там нет
export function fileFromClipboard(data: DataTransfer): File | null {
  const files = Array.from(data.files)
  return files.find((item) => item.type.startsWith('image/')) ?? files[0] ?? null
}

// Что тащат над окном: картинку, другой файл или вовсе не файл (например, выделенный текст — его поле ввода примет само).
// Пока файл не отпустили, окно видит только его тип, и то не всегда: файл неизвестного типа считается просто файлом
export type Dragged = 'picture' | 'file' | null
export function draggedKind(data: DataTransfer): Dragged {
  if (!Array.from(data.types).includes('Files')) return null
  const files = Array.from(data.items).filter((item) => item.kind === 'file')
  if (files.some((item) => TYPES.includes(item.type))) return 'picture'
  return 'file'
}

// Какие из брошенных файлов приложить: Kot отправляет по одному, первой берётся картинка, если она есть.
// rest — сколько файлов осталось неприложенными
export function fileFromDrop(data: DataTransfer): { file: File | null; rest: number } {
  const files = Array.from(data.files)
  const file = files.find((one) => TYPES.includes(one.type)) ?? files[0] ?? null
  return { file, rest: Math.max(0, files.length - 1) }
}
