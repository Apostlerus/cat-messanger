import { useEffect, useState } from 'react'
import { onCoreEvent } from '@/shared/api'
import { fetchGuests } from '../api/guestApi'
import { type GuestsState } from './types'

// Приглашение в Kot, кто по нему просится и кого просим мы. null — ещё не прочитано
export function useGuests(): GuestsState | null {
  const [state, setState] = useState<GuestsState | null>(null)
  useEffect(() => {
    let alive = true
    const read = () =>
      void fetchGuests().then(
        (next) => alive && setState(next),
        () => {}
      )
    const off = onCoreEvent((message) => {
      if (message.event === 'guests') read()
    })
    read()
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}
