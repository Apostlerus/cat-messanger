import { useCallback, useMemo } from 'react'
import { placesOf, termsOf } from '@/features/search-in-chat'
import { Mark } from '~/shared/ui'

// Чем подсветить сообщение: слова запроса и к нему ли сейчас перешли. null — его поиск не нашёл
export interface Found {
  terms: string[]
  now: boolean
}

// Какие сообщения ленты нашлись. У сообщения подсветка одна и та же, пока в нём ничего не изменилось: пузыри зря не
// перерисовываются
export function useFound(found: { query: string; positions: number[] } | null, current: number | null) {
  const marks = useMemo(() => {
    if (found === null) return null
    const terms = termsOf(found.query)
    return { all: { terms, now: false }, now: { terms, now: true }, positions: new Set(found.positions) }
  }, [found])
  return useCallback((pos: number): Found | null => (marks === null || !marks.positions.has(pos) ? null : pos === current ? marks.now : marks.all), [marks, current])
}

// Больше мест в одном сообщении не подсвечиваем: каждое — надпись внутри надписи, и тысячи их останавливали бы телефон
const MANY = 200

// Где в тексте кончается последнее место, которое подсветим
export const foundUntil = (text: string, found: Found) => placesOf(text, found.terms)[MANY - 1]?.[1] ?? Infinity

// Кусок текста, в котором слова запроса подсвечены, не дальше until. Стоит внутри Text
export function FoundText({ text, found, until = Infinity }: { text: string; found: Found; until?: number }) {
  const pieces = []
  let at = 0
  for (const [from, to] of placesOf(text, found.terms)) {
    if (from >= until) break
    if (from > at) pieces.push(text.slice(at, from))
    pieces.push(
      <Mark key={from} strong={found.now}>
        {text.slice(from, to)}
      </Mark>
    )
    at = to
  }
  pieces.push(text.slice(at))
  return pieces
}
