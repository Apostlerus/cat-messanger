// Картинка сообщения — в буфер обмена. Кладёт её туда главный процесс, PNG понимают все программы. У анимации это
// первый кадр
import { filesRequest } from '@/shared/api'
import { t } from '@/shared/lang'
import { type FeedEntry } from '../model/types'
import { loadPicture } from './pictureCache'

const FAILED = t('Картинку не удалось прочитать')

export async function copyPicture(chatId: string, entry: FeedEntry): Promise<unknown> {
  const url = await loadPicture(chatId, entry)
  if (url === null) throw new Error(t('Картинка ещё не загрузилась'))
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  } catch {
    throw new Error(FAILED)
  }
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (context === null) throw new Error(FAILED)
  context.drawImage(image, 0, 0)
  const png = canvas.toDataURL('image/png')
  return filesRequest<null>('copyPicture', { data: png.slice(png.indexOf(',') + 1) })
}
