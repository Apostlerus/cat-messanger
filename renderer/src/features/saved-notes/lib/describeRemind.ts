import { type RemindCard } from '@/entities/message'
import { formatMoment } from '@/shared/lib'
import { REPEATS } from '../config/texts'

// Что написать на карточке напоминания. reached — его время уже наступило
export function describeRemind(card: RemindCard, reached: boolean) {
  const finished = card.done !== null
  const due = !finished && reached
  const repeat = REPEATS.find(({ id }) => id === card.repeat)?.text ?? ''
  const notes = [!finished && card.at !== card.plan ? 'отложено' : '', repeat].filter((part) => part !== '')
  return {
    state: finished ? ('done' as const) : due ? ('due' as const) : ('waiting' as const),
    title: finished ? 'Выполнено' : due ? 'Пора: ' + formatMoment(card.at) : formatMoment(card.at),
    meta: card.done !== null ? formatMoment(card.done) : notes.length === 0 ? 'один раз' : notes.join(', ')
  }
}
