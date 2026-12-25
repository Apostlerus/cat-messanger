import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated } from 'react-native'
import { FLIGHT_MS, slowing } from '../lib/flight'

// Экран сначала выезжает, а снег идёт следом: вместе им на слабом телефоне тесно
const WAIT_MS = 400

// Полёт снега: 0 — начало, 1 — повис. started — пора его рисовать
export function useFlight() {
  const [flight] = useState(() => new Animated.Value(0))
  const [started, setStarted] = useState(false)

  useEffect(() => {
    const run = Animated.timing(flight, { toValue: 1, duration: FLIGHT_MS, easing: slowing, useNativeDriver: true })
    let gone = false
    const timer = setTimeout(async () => {
      // В Android выключены анимации: снег сразу висит в воздухе
      const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false)
      if (gone) return
      setStarted(true)
      if (still) flight.setValue(1)
      else run.start()
    }, WAIT_MS)
    return () => {
      gone = true
      clearTimeout(timer)
      run.stop()
    }
  }, [flight])

  return { flight, started }
}
