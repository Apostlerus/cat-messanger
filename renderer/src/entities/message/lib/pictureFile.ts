// Картинка сообщения файлом на диске. Кладёт её туда главный процесс
import { filesRequest } from '@/shared/api'
import { type FeedEntry } from '../model/types'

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
