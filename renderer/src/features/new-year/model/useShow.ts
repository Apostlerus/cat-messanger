import { useEffect, useState } from 'react'
import { onWatching } from '@/shared/lib'
import { SHOW_MS, showTime, startShow } from '@/shared/newyear'

// Салют: сколько миллисекунд он уже шёл, когда появился здесь; null — его нет. can — его здесь видно и он уместен.
// Выбрано ли окно, неважно: хватает того, что оно на экране. Но под чужим окном или игрой салют не пропадёт, а подождёт
export function useShow(can: boolean, come: boolean): number | null {
  const [since, setSince] = useState(showTime)

  useEffect(() => {
    if (!can || !come) return
    const look = () => {
      if (document.visibilityState === 'visible' && startShow()) setSince(0)
    }
    look()
    return onWatching(look)
  }, [can, come])

  useEffect(() => {
    if (since === null) return
    const timer = setTimeout(() => setSince(null), SHOW_MS - since)
    return () => clearTimeout(timer)
  }, [since])

  return can ? since : null
}
