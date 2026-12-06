import { useCallback, useEffect, useState } from 'react'
import { applyTheme, currentTheme, saveTheme, watchSystem, type Theme } from '@/shared/ui'

// Тема окна и её смена. Вызывается один раз, там, где окно собрано целиком: слежение за темой системы
// должно идти всё время, а не только пока открыто меню с переключателем
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(currentTheme)

  // Пока человек не выбрал тему сам, она идёт за настройкой системы
  useEffect(
    () =>
      watchSystem((next) => {
        applyTheme(next)
        setTheme(next)
      }),
    []
  )

  // Выбор человека запоминается на этом устройстве
  const choose = useCallback((next: Theme) => {
    saveTheme(next)
    setTheme(next)
  }, [])

  return { theme, choose }
}
