import { useEffect, useState } from 'react'

// Который час, раз в секунду, пока идёт разговор: since — когда он начался, null — ещё нет
export function useNow(since: number | null): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (since === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [since])
  return now
}
