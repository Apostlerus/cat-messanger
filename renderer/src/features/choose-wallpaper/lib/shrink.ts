// Своя картинка для фона: открыть, уменьшить и уложить в строку data:, которая поместится в хранилище окна.
// Хранилище страницы маленькое (несколько мегабайт), поэтому картинка ужимается заметно сильнее, чем при отправке

import { t } from '@/shared/lang'

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
export const ACCEPT = TYPES.join(',')

// Длинная сторона после уменьшения: хватает на большой монитор, фон всё равно под сообщениями
const MAX_SIDE = 1920
const QUALITY = 0.82
// Файл больше этого даже не открываем
const MAX_SOURCE = 64 * 1024 * 1024

export async function shrinkWallpaper(file: File): Promise<string> {
  if (!TYPES.includes(file.type)) throw new Error(t('Это не картинка. Подходят JPEG, PNG, WebP и GIF'))
  if (file.size > MAX_SOURCE) throw new Error(t('Файл больше 64 МБ: такую картинку фоном не поставить'))
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(t('Файл не открывается как картинка'))
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (context === null) throw new Error(t('Картинку не удалось обработать'))
    // У JPEG прозрачности нет: прозрачные места станут белыми
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', QUALITY)
  } finally {
    bitmap.close()
  }
}
