import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { type FlatList } from 'react-native'
import { type FeedRow } from '@/entities/message'

const STEP = 100
// Дольше не ищем: лента остаётся там, куда доехала
const PATIENCE = 5000
const FLASH = 1600

// Сообщение считается видимым, когда от него на экране хотя бы десятая часть
const VIEWABILITY = { itemVisiblePercentThreshold: 10, minimumViewTime: 0 }

// Прокрутить ленту к сообщению и подсветить его. Высоты сообщений, до которых лента ещё не дорисована, неизвестны:
// первая прокрутка почти всегда промахивается, а пока дорисовываются соседи, место сдвигается. Поэтому лента
// подкручивается снова и снова, пока сообщение не окажется на экране и не останется там
export function useSeekMessage(list: RefObject<FlatList<FeedRow> | null>, rows: FeedRow[]) {
  const [flash, setFlash] = useState<number | null>(null)
  const goal = useRef<{ pos: number; till: number; calm: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const visible = useRef(new Set<number>())
  // Лента уже показана: известно, какие сообщения на экране
  const [looked, setLooked] = useState(false)
  const latest = useRef(rows)
  latest.current = rows

  const step = useCallback(() => {
    const now = goal.current
    if (now === null) return
    const index = latest.current.findIndex(({ entry }) => entry.pos === now.pos)
    now.calm = visible.current.has(now.pos) ? now.calm + 1 : 0
    if (index === -1 || now.calm > 2 || performance.now() > now.till) {
      goal.current = null
      setFlash(now.pos)
      return
    }
    list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false })
    timer.current = setTimeout(step, STEP)
  }, [list])

  const stop = useCallback(() => {
    goal.current = null
    clearTimeout(timer.current)
  }, [])
  useEffect(() => stop, [stop])

  const seek = useCallback(
    (pos: number) => {
      stop()
      goal.current = { pos, till: performance.now() + PATIENCE, calm: 0 }
      step()
    },
    [step, stop]
  )

  useEffect(() => {
    if (flash === null) return
    const end = setTimeout(() => setFlash(null), FLASH)
    return () => clearTimeout(end)
  }, [flash])

  return {
    seek,
    // Человек потянул ленту сам
    stop,
    // Какое сообщение сейчас подсвечено
    flash,
    looked,
    onScreen: (pos: number) => visible.current.has(pos),
    // Свойства FlatList, без которых поиск слеп
    feed: {
      viewabilityConfig: VIEWABILITY,
      onViewableItemsChanged: useCallback(({ viewableItems }: { viewableItems: { item: FeedRow }[] }) => {
        visible.current = new Set(viewableItems.map(({ item }) => item.entry.pos))
        if (viewableItems.length > 0) setLooked(true)
      }, []),
      onScrollToIndexFailed: ({ index, averageItemLength }: { index: number; averageItemLength: number }) =>
        list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false })
    }
  }
}
