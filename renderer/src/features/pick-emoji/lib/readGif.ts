import { t } from '@/shared/lang'

// Гифка из файла для своей коллекции: байты строкой base64 и размеры. Ядро сверит заголовок само (core/gifs.js),
// а окно заранее отказывает в том, что ядро всё равно не примет
const MAX_BYTES = 8 * 1024 * 1024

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

export async function readGif(file: File) {
  if (file.type !== 'image/gif') throw new Error(t('Это не гифка: подходят только файлы GIF'))
  if (file.size > MAX_BYTES) throw new Error(t('Гифка больше 8 МБ: такие не добавляются'))
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(t('Файл не открывается как картинка'))
  }
  const { width, height } = bitmap
  bitmap.close()
  return { data: await toBase64(file), width, height }
}
