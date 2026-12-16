import { useCallback, useEffect, useRef, useState } from 'react'
import { readFeed, type FeedEntry } from '@/entities/message'
import { onCoreEvent } from '@/shared/api'

// Сколько записей ленты показывать сразу и сколько добавлять кнопкой «Показать более ранние»
const PAGE = 100

// Лента открытого чата: показанный кусок и его обновление.
// onError получает отказ ядра текстом для человека
export function useFeed(chatId: string, onError: (message: string) => void) {
  const [entries, setEntries] = useState<FeedEntry[]>([])
  const [earlier, setEarlier] = useState(false)
  const [count, setCount] = useState(PAGE)
  // Номер последнего чтения. Ответ на более раннее чтение уже не показываем: оно могло начаться до перехода
  // к сообщению (reveal) и вернуть кусок без него
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++latest.current
    try {
      const page = await readFeed(chatId, count)
      if (mine !== latest.current) return
      setEntries(page.entries)
      setEarlier(page.earlier)
    } catch (err) {
      onError((err as Error).message)
    }
  }, [chatId, count, onError])

  // Показывает ленту от места pos: читает раньше, пока это место не окажется среди показанных.
  // Отвечает, получилось ли
  const reveal = useCallback(
    async (pos: number) => {
      let want = count
      try {
        for (let step = 0; step < 100; step++) {
          const page = await readFeed(chatId, want)
          if (page.entries.some((entry) => entry.pos === pos)) {
            // Переход к сообщению важнее: чтения, начатые раньше, свой кусок уже не покажут
            latest.current++
            setEntries(page.entries)
            setEarlier(page.earlier)
            setCount(want)
            return true
          }
          if (!page.earlier) return false
          want += PAGE
        }
      } catch (err) {
        onError((err as Error).message)
      }
      return false
    },
    [chatId, count, onError]
  )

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
    hasEarlier: earlier,
    showEarlier: () => setCount(count + PAGE),
    reveal
  }
}
