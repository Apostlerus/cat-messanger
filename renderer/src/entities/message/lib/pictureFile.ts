// Картинка сообщения за пределами Kot: в буфере обмена и файлом на диске. Кладёт её туда главный процесс
import { filesRequest } from '@/shared/api'
import { t } from '@/shared/lang'
import { type FeedEntry } from '../model/types'
import { loadPicture } from './pictureCache'

const FAILED = t('Картинку не удалось прочитать')

// Имени у картинок в Kot нет: файл называется по времени сообщения. Расширение добавит главный процесс, он видит байты
export function pictureName(ts: number): string {
  const at = new Date(ts)
  const two = (value: number) => String(value).padStart(2, '0')
  return (
    'Kot ' +
    [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join('-') +
    ' ' +
    [two(at.getHours()), two(at.getMinutes()), two(at.getSeconds())].join('-')
  )
}

// «Сохранить как…»: байты те же, что прислали. null — человек передумал
export const savePicture = (chatId: string, entry: FeedEntry) =>
  filesRequest<{ path: string } | null>('savePicture', { id: chatId, pos: entry.pos, name: pictureName(entry.ts) })

// В буфер обмена картинка идёт как PNG: его понимают все программы. У анимации это первый кадр
export async function copyPicture(chatId: string, entry: FeedEntry): Promise<void> {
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
  await filesRequest<null>('copyPicture', { data: png.slice(png.indexOf(',') + 1) })
}
