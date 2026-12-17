import { useCallback, useEffect, useState } from 'react'
import { applyTheme, currentChoice, saveTheme, watchSystem, type ThemeChoice } from '@/shared/ui'

// Выбор темы и его смена. Вызывается один раз, там, где окно собрано целиком: слежение за темой Windows
// должно идти всё время, а не только пока открыто меню с выбором
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(currentChoice)

  // Пока человек не выбрал тему сам, она идёт за настройкой Windows
  useEffect(() => watchSystem(applyTheme), [])

  // Выбор человека запоминается на этом устройстве
  const choose = useCallback((next: ThemeChoice) => {
    saveTheme(next)
    setChoice(next)
  }, [])

  return { choice, choose }
}
