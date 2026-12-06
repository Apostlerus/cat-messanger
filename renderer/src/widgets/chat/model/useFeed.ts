import { useCallback, useEffect, useState } from 'react'
import { readFeed, type FeedEntry } from '@/entities/message'
import { onCoreEvent } from '@/shared/api'

// Сколько записей ленты показывать сразу и сколько добавлять кнопкой «Показать более ранние»
const PAGE = 100

// Лента открытого чата: показанный кусок и его обновление.
// onError получает отказ ядра текстом для человека
export function useFeed(chatId: string, onError: (message: string) => void) {
  const [entries, setEntries] = useState<FeedEntry[]>([])
  const [size, setSize] = useState(0)
  const [count, setCount] = useState(PAGE)

  const reload = useCallback(async () => {
    try {
      const page = await readFeed(chatId, count)
      setEntries(page.entries)
      setSize(page.size)
    } catch (err) {
      onError((err as Error).message)
    }
  }, [chatId, count, onError])

  useEffect(() => {
    // Ядро сообщает, что лента этого чата изменилась; окно перечитывает показанный кусок.
    // Подписка раньше первого чтения: изменение между ними не потеряется
    const off = onCoreEvent((message) => {
      if (message.event === 'feed' && message.data.id === chatId) reload()
    })
    reload()
    return off
  }, [chatId, reload])

  return {
    entries,
    reload,
    // В ленте есть записи раньше показанных
    hasEarlier: entries.length < size,
    showEarlier: () => setCount(count + PAGE)
  }
}
