import { useEffect, useState } from 'react'
import { type ReachState } from './types'

// Как часто смотреть, кто появился в сети
const REFRESH = 2000

// Кого сейчас можно позвать: id чата -> на связи ли собеседник. null — ответа ещё нет.
// fetch — запрос к ядру; он должен быть одним и тем же при каждой отрисовке
export function useReach(fetch: () => Promise<{ chatId: string; state: ReachState }[]>) {
  const [reach, setReach] = useState<Map<string, ReachState> | null>(null)
  useEffect(() => {
    let over = false
    const look = async () => {
      const list = await fetch().catch(() => null)
      if (!over && list !== null) setReach(new Map(list.map(({ chatId, state }) => [chatId, state])))
    }
    look()
    const timer = setInterval(look, REFRESH)
    return () => {
      over = true
      clearInterval(timer)
    }
  }, [fetch])
  return reach
}
