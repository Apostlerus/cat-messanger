import { useLayoutEffect } from 'react'
import { secureScreen } from '~/shared/native'

// Пароль уже спрятан, а на экране ещё мгновение стоит кадр с ним: следующий Android рисует не сразу. Поэтому запрет
// снимаем с запасом, иначе тот кадр попал бы в запись экрана
const LATE = 1000

let holders = 0
let release: ReturnType<typeof setTimeout> | undefined

// Пока на экране пароль, Android не даёт сделать снимок экрана и не показывает Kot в списке недавних программ.
// Мест с паролями может быть открыто несколько: запрет снимает последнее. А включить его надо раньше, чем пароль
// нарисуют, поэтому эффект здесь — до рисования
export function useSecure(on: boolean) {
  useLayoutEffect(() => {
    if (!on) return undefined
    clearTimeout(release)
    if (holders++ === 0) void secureScreen(true)
    return () => {
      if (--holders === 0) release = setTimeout(() => void secureScreen(false), LATE)
    }
  }, [on])
}
