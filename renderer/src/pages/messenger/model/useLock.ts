import { useCallback, useEffect, useState } from 'react'
import { fetchLock, lockNow, type LockSettings } from '@/entities/identity'
import { onCoreEvent } from '@/shared/api'

// Код-пароль для страницы: настройки, «заблокировать сейчас» и клавиши Ctrl+L.
// notice — почему заблокировать не вышло; пропадает само
const NOTICE_TIME = 4000

export function useLock() {
  const [settings, setSettings] = useState<LockSettings | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const enabled = settings !== null && settings.enabled

  useEffect(() => {
    const read = () => void fetchLock().then(setSettings, () => {})
    read()
    // Код-пароль могли задать и не в настройках, а заводя первый пароль в «Сохранённых»
    return onCoreEvent(({ event }) => {
      if (event === 'secrets') read()
    })
  }, [])

  const lock = useCallback(() => {
    lockNow().catch((err: Error) => setNotice(err.message))
  }, [])

  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() => setNotice(null), NOTICE_TIME)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!enabled) return
    const onKey = (evt: KeyboardEvent) => {
      // По месту клавиши, а не по букве: в русской раскладке на ней «д»
      if (evt.code !== 'KeyL' || !evt.ctrlKey || evt.altKey || evt.shiftKey || evt.metaKey) return
      evt.preventDefault()
      lock()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled, lock])

  return { settings, setSettings, enabled, lock, notice }
}
