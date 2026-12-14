import { useEffect } from 'react'

// Пока на экране видео, он не гаснет: человек смотрит, а мышь и клавиатуру не трогает. Свёрнутому окну
// браузер такого не разрешает и просьбу снимает сам, поэтому, когда окно показали снова, просим ещё раз
export function useScreenAwake(on: boolean) {
  useEffect(() => {
    if (!on) return
    let lock: WakeLockSentinel | null = null
    let over = false
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      const got = await navigator.wakeLock.request('screen').catch(() => null)
      if (over) got?.release()
      else lock = got
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', ask)
      lock?.release()
    }
  }, [on])
}
