import { useEffect, useState } from 'react'

// Наступило ли уже это время. Карточка в открытой ленте сама замечает, что напоминанию пора.
// Будильник ставится не дальше часа: компьютер мог спать, а часы — перевестись
const LONGEST = 60 * 60 * 1000

export function useReached(at: number): boolean {
  const [, setTurn] = useState(0)
  const left = at - Date.now()
  useEffect(() => {
    if (left <= 0) return
    const timer = window.setTimeout(() => setTurn((turn) => turn + 1), Math.min(left, LONGEST))
    return () => window.clearTimeout(timer)
  })
  return left <= 0
}
