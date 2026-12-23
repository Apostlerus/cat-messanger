import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { isUnrestricted, noticesAllowed } from '~/shared/native'

const read = () => ({ allowed: noticesAllowed(), free: isUnrestricted() })

// Разрешения Android: показывает ли он уведомления Kot (allowed) и не отключает ли его, пока телефон лежит (free).
// Дают их в окне системы: вернувшись, смотрим, что решили
export function usePermits() {
  const [permits, setPermits] = useState(read)
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => setPermits(read()))
    return () => sub.remove()
  }, [])
  return permits
}
