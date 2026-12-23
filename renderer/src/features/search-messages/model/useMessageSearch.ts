import { useEffect, useRef, useState } from 'react'
import { searchMessages, type FoundPage } from '@/entities/message'
import { onCoreEvent } from '@/shared/api'
import { spokenFound } from '@/shared/lang'

// Ищем, когда набрано хотя бы две буквы: по одной нашлось бы почти всё. Так же решает и ядро
export const searchable = (query: string) => query.replace(/\s+/g, '').length >= 2

// Пауза после последнего нажатия клавиши, прежде чем искать, и после новостей ядра о ленте
const TYPING = 200
const SETTLE = 400

interface Found extends FoundPage {
  // По какому запросу найдено
  query: string
}

// Сообщения, найденные по набранному. found = null — ещё не искали или искать нечего (active = false).
// Пока ищется новое, остаётся найденное по прежнему запросу (fresh = false): список не мигает на каждой букве.
// Пока поиск открыт, новые и исправленные сообщения попадают в найденное сами
export function useMessageSearch(query: string) {
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Ответ на устаревший запрос не показываем: человек успел набрать другое
  const latest = useRef(0)
  const active = searchable(query)

  useEffect(() => {
    latest.current++
    setError(null)
    if (!active) {
      setFound(null)
      return
    }
    const run = async () => {
      const mine = ++latest.current
      try {
        const page = await searchMessages(query)
        if (mine === latest.current) setFound({ ...page, results: page.results.map(spokenFound), query })
      } catch (err) {
        if (mine !== latest.current) return
        setFound({ total: 0, results: [], query })
        setError((err as Error).message)
      }
    }
    const typing = setTimeout(run, TYPING)
    let settle: ReturnType<typeof setTimeout> | undefined
    const off = onCoreEvent((message) => {
      if (message.event !== 'feed') return
      clearTimeout(settle)
      settle = setTimeout(run, SETTLE)
    })
    return () => {
      clearTimeout(typing)
      clearTimeout(settle)
      off()
    }
  }, [query, active])

  return { active, found: active ? found : null, fresh: found !== null && found.query === query, error }
}
