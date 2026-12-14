import { useEffect, useState, useSyncExternalStore } from 'react'
import { CallSession } from './callSession'

// Звонок для страницы: состояние и действия. Вызывается один раз, там, где окно собрано целиком:
// входящий звонок приходит, что бы ни было открыто
export function useCallSession() {
  const [session] = useState(() => new CallSession())
  const state = useSyncExternalStore(session.subscribe, session.snapshot)
  useEffect(session.attach, [session])
  return { state, session }
}
