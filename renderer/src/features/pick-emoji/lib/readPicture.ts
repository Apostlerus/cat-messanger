import { t } from '@/shared/lang'

// Картинка из файла для своей коллекции: байты строкой base64 и размеры. Ядро сверит заголовок само
// (core/collection.js), а окно заранее отказывает в том, что ядро всё равно не примет
export interface ReadPicture {
  data: string
  width: number
  height: number
}

const MB = 1024 * 1024
const MAX_GIF = 8 * MB
// Столько весит стикер вместе с движением (core/stickers.js)
const MAX_STICKER = 2 * MB
// Файл больше этого окно даже не открывает
const MAX_SOURCE = 64 * MB
// Длинная сторона стикера, в точках: в ленте он 176, а на плотном экране точек втрое больше
const SIDE = 512
const JPEG_QUALITY = 0.9

export const GIF_TYPES = 'image/gif'
export const STICKER_TYPES = 'image/png,image/webp,image/jpeg,image/gif'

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

async function open(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    throw new Error(t('Файл не открывается как картинка'))
  }
}

// Файл как есть: у движущейся картинки от перерисовки остался бы один кадр
async function whole(file: File): Promise<ReadPicture> {
  const { width, height, close } = await open(file).then((bitmap) => ({ width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }))
  close()
  return { data: await toBase64(file), width, height }
}

export async function readGif(file: File): Promise<ReadPicture> {
  if (file.type !== 'image/gif') throw new Error(t('Это не гифка: подходят только файлы GIF'))
  if (file.size > MAX_GIF) throw new Error(t('Гифка больше 8 МБ: такие не добавляются'))
  return whole(file)
}

// Есть ли в рисунке прозрачные места
function clear(context: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = context.getImageData(0, 0, width, height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

// Стикер перерисовывается заново: он уменьшается, а сведения, которые пишет в снимок камера, из файла уходят.
// Прозрачный фон сохраняется. У снимка его нет, и он уходит как JPEG: так он легче в несколько раз
export async function readSticker(file: File): Promise<ReadPicture> {
  if (!STICKER_TYPES.split(',').includes(file.type)) throw new Error(t('Это не картинка: подходят PNG, WebP, JPEG и GIF'))
  if (file.type === 'image/gif') {
    if (file.size > MAX_STICKER) throw new Error(t('GIF больше 2 МБ: такой стикер не добавляется'))
    return whole(file)
  }
  if (file.size > MAX_SOURCE) throw new Error(t('Файл больше 64 МБ: такие картинки не открываются'))
  const bitmap = await open(file)
  try {
    const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context === null) throw new Error(t('Картинку не удалось обработать'))
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const mime = clear(context, canvas.width, canvas.height) ? 'image/png' : 'image/jpeg'
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, JPEG_QUALITY))
    if (blob === null) throw new Error(t('Картинку не удалось обработать'))
    return { data: await toBase64(blob), width: canvas.width, height: canvas.height }
  } finally {
    bitmap.close()
  }
}
