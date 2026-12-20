import { useEffect } from 'react'
import { secureScreen } from '~/shared/native'

let holders = 0

// Пока на экране пароль, Android не даёт сделать снимок экрана и не показывает Kot в списке недавних программ.
// Мест с паролями может быть открыто несколько: запрет снимает последнее
export function useSecure(on: boolean) {
  useEffect(() => {
    if (!on) return undefined
    if (holders++ === 0) void secureScreen(true)
    return () => {
      if (--holders === 0) void secureScreen(false)
    }
  }, [on])
}
