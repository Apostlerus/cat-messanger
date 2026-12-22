import { useMemo, useState } from 'react'
import { type GroupPerson } from '@/entities/chat'
import { mentionAt, suggestMentions, type MentionOption } from '../lib/suggest'

// Подсказка имён над полем ввода: что предложить и какая строка выбрана.
//   people  участники группы; null — звать некого (чат на двоих, «Сохранённые»)
//   value   что сейчас в поле
//   insert  поставить текст на место [start, end) поля
export function useMentions(people: GroupPerson[] | null, value: string, insert: (start: number, end: number, piece: string) => void) {
  // Что в поле и где курсор; null — курсора в поле нет или выделен кусок
  const [spot, setSpot] = useState<{ value: string; caret: number } | null>(null)
  // Строка, выбранная стрелками, и для какого набора: набрали дальше — снова первая
  const [chosen, setChosen] = useState<{ query: string; index: number } | null>(null)
  // Место «@», у которого от подсказки отказались клавишей Esc
  const [refused, setRefused] = useState<number | null>(null)

  const typed = people === null || spot === null || spot.value !== value ? null : mentionAt(spot.value, spot.caret)
  const at = typed === null ? null : typed.at
  const query = typed === null ? null : typed.query
  const options = useMemo(() => (people === null || query === null ? [] : suggestMentions(people, query)), [people, query])
  const open = at !== null && options.length > 0 && refused !== at
  const index = !open || chosen === null || chosen.query !== query ? 0 : Math.min(chosen.index, options.length - 1)

  const pick = (option: MentionOption) => {
    if (typed === null || spot === null) return
    const spaced = /^\s/.test(spot.value.slice(spot.caret))
    insert(typed.at, spot.caret, option.tag + (spaced ? '' : ' '))
    setRefused(null)
  }

  return {
    options: open ? options : [],
    index,
    pick,
    // Курсор в поле сдвинулся или текст изменился
    onCaret: (now: string, caret: number | null) => {
      setSpot(caret === null ? null : { value: now, caret })
      // «@», от подсказки у которого отказались, стёрли: следующее начинается заново
      if (refused !== null && now[refused] !== '@') setRefused(null)
    },
    // Нажата клавиша в поле. Отвечает, забрала ли её подсказка
    onKey: (key: string) => {
      if (!open || query === null) return false
      const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
      if (step !== 0) setChosen({ query, index: (index + step + options.length) % options.length })
      else if (key === 'Enter' || key === 'Tab') pick(options[index])
      else if (key === 'Escape') setRefused(at)
      else return false
      return true
    }
  }
}
