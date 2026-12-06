import { dayKey, formatDay } from '@/shared/lib'
import { type FeedEntry } from '../model/types'

// По какому времени сообщение стоит в ленте: история — по времени написания, остальное — по приходу
export const messageMoment = (entry: FeedEntry) => (entry.history ? entry.ts : entry.at)

// Сообщение так, как оно стоит в ленте
export interface FeedRow {
  entry: FeedEntry
  // Подпись разделителя дней перед сообщением. null — день тот же, что у предыдущего
  day: string | null
  // Последнее в пачке подряд идущих сообщений одного человека: у него «хвостик», после него отступ
  tail: boolean
}

// Раскладывает ленту: где стоят разделители дней и где кончаются пачки
export function layoutFeed(entries: FeedEntry[]): FeedRow[] {
  let previousDay = ''
  return entries.map((entry, index) => {
    // Разделители дней идут по дню прихода: лента стоит в порядке прихода.
    // У истории, полученной разом при входе устройства, день прихода один на всё, поэтому там — день написания
    const key = dayKey(messageMoment(entry))
    const separator = key !== previousDay
    previousDay = key
    // Пачка кончается, когда дальше пишет другой человек или начинается другой день
    const next = index + 1 < entries.length ? entries[index + 1] : null
    const tail = next === null || next.mine !== entry.mine || dayKey(messageMoment(next)) !== key
    return { entry, day: separator ? formatDay(messageMoment(entry)) : null, tail }
  })
}
