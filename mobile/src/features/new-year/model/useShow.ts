import { useEffect, useState } from 'react'
import { AccessibilityInfo, AppState } from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { SHOW_MS, showTime, startShow, useNewYear } from '@/shared/newyear'
import { useCall } from '~/entities/call'

// Салют: сколько миллисекунд он уже шёл, когда появился на этом экране; null — его нет. Он идёт на том экране, который
// сверху, и ждёт, если всё закрыл разговор
export function useShow(): number | null {
  const { look, come } = useNewYear()
  const focused = useIsFocused()
  const { open } = useCall()
  const can = look && come && focused && !open
  const [since, setSince] = useState<number | null>(null)

  useEffect(() => {
    if (!can) return setSince(null)
    const see = () => {
      if (AppState.currentState !== 'active') return
      startShow()
      setSince(showTime())
    }
    // В Android выключены анимации: вспышек во весь экран человек не хочет
    let sub: { remove: () => void } | null = null
    let gone = false
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (still || gone) return
        see()
        sub = AppState.addEventListener('change', see)
      })
    return () => {
      gone = true
      sub?.remove()
    }
  }, [can])

  useEffect(() => {
    if (since === null) return
    const timer = setTimeout(() => setSince(null), SHOW_MS - since)
    return () => clearTimeout(timer)
  }, [since])

  return since
}
