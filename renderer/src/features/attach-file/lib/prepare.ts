// Подготовка выбранного файла к отправке.
//
// Хранит и передаёт картинки ядро (core/pictures.js). Окно делает то, чего ядро не умеет:
// открывает картинку, узнаёт её размеры в точках и при необходимости уменьшает.
import { type PictureDraft } from '@/entities/message'
import { onDisk } from '@/shared/api'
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
// Сторона маленькой картинки в точках: вдвое больше места, которое ей отведено, ради чётких экранов
const THUMB_SIDE = 136

// Картинка, подготовленная к отправке
export interface PreparedPicture extends PictureDraft {
  // Размер в байтах после подготовки
  size: number
  // Адрес data: для предпросмотра
  url: string
  // То же, но маленький квадрат из середины. Когда картинок много, показывать все целиком дорого: каждая
  // разворачивается в памяти в полный размер
  thumb: string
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

function thumbOf(bitmap: ImageBitmap): string {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = THUMB_SIDE
  const context = canvas.getContext('2d')
  if (context === null) throw new Error(FAILED)
  const side = Math.min(bitmap.width, bitmap.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, THUMB_SIDE, THUMB_SIDE)
  return canvas.toDataURL('image/webp', JPEG_QUALITY)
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
    return { data, mime, width, height, size: blob.size, url: 'data:' + mime + ';base64,' + data, thumb: thumbOf(bitmap), reduced }
  } finally {
    bitmap.close()
  }
}

// Байты файла строкой base64: так небольшой файл без места на диске уходит ядру
export const fileToBase64 = (file: Blob) => toBase64(file)

// Картинка ли это, которую окно умеет подготовить
export const isPicture = (file: File) => TYPES.includes(file.type)

// Файлы из буфера обмена: снимок экрана или то, что скопировали в Проводнике. Рядом с файлом с диска программы иногда
// кладут его же картинкой, без места на диске: это не второе вложение
export function filesFromClipboard(data: DataTransfer): File[] {
  const files = Array.from(data.files)
  const real = files.length > 1 ? files.filter(onDisk) : []
  return real.length > 0 ? real : files
}

// Как сортирует Проводник: числа по величине, латиница раньше кириллицы. Русский порядок в браузере — наоборот
const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
type Order = (a: File, b: File) => number
const byName: Order = (a, b) => names.compare(a.name, b.name)
// В каком ещё порядке файлы бывают в папке: от новых к старым, от старых к новым, по имени с конца
const FOLDER_ORDERS: Order[] = [byName, (a, b) => b.lastModified - a.lastModified, (a, b) => a.lastModified - b.lastModified, (a, b) => byName(b, a)]

// Стоят ли файлы в таком порядке. Одинаковые ни о чём не говорят: нужна хоть одна пара разных
function standBy(order: Order, files: File[]): boolean {
  const steps = files.slice(1).map((file, i) => order(files[i], file))
  return steps.every((step) => step <= 0) && steps.some((step) => step < 0)
}

// Файлы в том порядке, в каком они лежат в папке. Windows ставит первым тот, на который нажали последним или за который
// тащили: десять снимков подряд ушли бы, начиная с десятого. Остальные идут как в папке, и по ним видно, куда вернуть
// первый. Когда их всего два, видеть не по чему: встают по имени
export function asInFolder(files: File[]): File[] {
  const order = files.length === 2 ? byName : FOLDER_ORDERS.find((one) => standBy(one, files.slice(1)))
  return order === undefined ? files : [...files].sort(order)
}

// Что тащат над окном: сколько файлов и картинка ли это. null — не файл (например, выделенный текст: его поле ввода
// примет само). Пока файл не отпустили, окно видит только его тип, и то не всегда: файл неизвестного типа считается
// просто файлом
export interface Dragged {
  kind: 'picture' | 'file'
  count: number
}
export function draggedFiles(data: DataTransfer): Dragged | null {
  if (!Array.from(data.types).includes('Files')) return null
  const files = Array.from(data.items).filter((item) => item.kind === 'file')
  return { kind: files.some((item) => TYPES.includes(item.type)) ? 'picture' : 'file', count: Math.max(1, files.length) }
}
