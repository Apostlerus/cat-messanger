import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { callScreenAllowed, isUnrestricted, noticesAllowed } from '~/shared/native'

const read = () => ({ allowed: noticesAllowed(), free: isUnrestricted(), ringing: callScreenAllowed() })

// Разрешения Android: показывает ли он уведомления Kot (allowed), не отключает ли его, пока телефон лежит
// (free), и виден ли звонок на запертом экране (ringing).
// Дают их в окне системы: вернувшись, смотрим, что решили
export function usePermits() {
  const [permits, setPermits] = useState(read)
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => setPermits(read()))
    return () => sub.remove()
  }, [])
  return permits
}
