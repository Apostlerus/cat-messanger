import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { searchChat } from '@/entities/message'
import { onCoreEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { termsOf } from '../lib/terms'

// Сколько ждать после последней набранной буквы, прежде чем искать
const PAUSE = 250

interface Found {
  // По какому запросу найдено
  query: string
  total: number
  // Места найденных сообщений, от нового к старому
  positions: number[]
}

// Поиск по открытому чату: строка открыта или нет, запрос, найденное и номер того, к которому перешли.
// show переходит к сообщению в ленте (прокрутка, подгрузка раньше, подсветка). Номер 0 — самое новое найденное;
// older идёт вверх по ленте, newer — вниз
export function useChatSearch(chatId: string, show: (pos: number) => void, onError: (message: string) => void) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const [at, setAt] = useState(0)
  // Растёт с каждым «открыть»: строка ставит курсор в поле, даже если уже открыта
  const [focus, setFocus] = useState(0)
  const showRef = useRef(show)
  showRef.current = show
  const errorRef = useRef(onError)
  errorRef.current = onError
  const active = open && termsOf(query).length > 0
  const current = found !== null && found.positions.length > 0 ? found.positions[Math.min(at, found.positions.length - 1)] : null
  const currentRef = useRef(current)
  currentRef.current = current

  // Новый запрос: ищем после паузы и переходим к самому новому найденному
  useEffect(() => {
    if (!active) {
      setFound(null)
      setAt(0)
      return
    }
    let stale = false
    const timer = setTimeout(async () => {
      try {
        const result = await searchChat(chatId, query)
        if (stale) return
        setFound({ query, ...result })
        setAt(0)
        if (result.positions.length > 0) showRef.current(result.positions[0])
      } catch (err) {
        if (!stale) errorRef.current((err as Error).message)
      }
    }, PAUSE)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [chatId, query, active])

  // Лента изменилась (пришло, исправили, убрали): найденное пересчитывается, но к нему не перескакиваем —
  // остаёмся у того же сообщения, а если его больше нет, у ближайшего более раннего
  useEffect(() => {
    if (!active) return
    let stale = false
    const off = onCoreEvent(async (message) => {
      if (message.event !== 'feed' || message.data.id !== chatId) return
      try {
        const result = await searchChat(chatId, query)
        if (stale) return
        const was = currentRef.current
        const next = was === null ? 0 : result.positions.findIndex((pos) => pos <= was)
        setFound({ query, ...result })
        setAt(next === -1 ? Math.max(0, result.positions.length - 1) : next)
      } catch {
        // Пересчитать не вышло — остаётся прежнее найденное
      }
    })
    return () => {
      stale = true
      off()
    }
  }, [chatId, query, active])

  const fresh = found !== null && found.query === query
  const go = (step: 1 | -1) => {
    if (!fresh || found.positions.length === 0) return
    const next = Math.min(found.positions.length - 1, Math.max(0, at + step))
    setAt(next)
    showRef.current(found.positions[next])
  }

  const start = useCallback(() => {
    setOpen(true)
    setFocus((n) => n + 1)
  }, [])
  const close = useCallback(() => {
    setOpen(false)
    setQuery('')
  }, [])

  const count = useMemo(() => {
    if (!active) return ''
    if (!fresh) return '…'
    if (found.total === 0) return t('Ничего не нашлось')
    return t('{at} из {total}', { at: at + 1, total: found.total })
  }, [active, fresh, found, at])

  return {
    open,
    query,
    setQuery,
    // Найденное по текущему запросу: для подсветки. null — пока не искали
    found: active ? found : null,
    current: active ? current : null,
    count,
    canOlder: fresh && at < found.positions.length - 1,
    canNewer: fresh && at > 0,
    older: () => go(1),
    newer: () => go(-1),
    focus,
    start,
    close
  }
}
