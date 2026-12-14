import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { markFeedSeen } from '@/entities/message'

// Смотрит ли человек в окно: оно выбрано и его видно. Свёрнутое окно и окно, целиком закрытое другим,
// страница считает невидимым. Одного «выбрано» мало: у закрытого другим окном оно может оставаться
const watching = () => document.visibilityState === 'visible' && document.hasFocus()

// Отмечает сообщения прочитанными. Человек видел сообщение, если чат открыт, лента стоит внизу, а в окно смотрят.
// Ядро по этой отметке считает непрочитанные.
//
// lastPos — место последнего показанного сообщения (null — лента пуста); atBottom — стоит ли лента внизу;
// covered — переписка закрыта, на её месте видео звонка.
// Возвращает функцию, которую зовут, когда лента докручена до низа
export function useMarkRead(chatId: string, lastPos: number | null, atBottom: RefObject<boolean>, covered: boolean) {
  // До какого места ленты ядру уже сказано «человек это видел»
  const seen = useRef<number | null>(null)

  const markSeen = useCallback(() => {
    if (lastPos === null || covered || !atBottom.current || !watching()) return
    if (seen.current !== null && seen.current >= lastPos) return
    seen.current = lastPos
    markFeedSeen(chatId, lastPos).catch(() => {})
  }, [chatId, lastPos, atBottom, covered])

  // Отметка ставится, когда приходит новое сообщение и когда человек возвращается в окно
  useEffect(() => {
    markSeen()
    window.addEventListener('focus', markSeen)
    document.addEventListener('visibilitychange', markSeen)
    return () => {
      window.removeEventListener('focus', markSeen)
      document.removeEventListener('visibilitychange', markSeen)
    }
  }, [markSeen])

  return markSeen
}
