import { AppState } from 'react-native'
import { checkNewYear, followNewYear } from '@/shared/newyear'

// Зовётся один раз, до первой отрисовки. Пока Kot спрятан, часы страницы могут стоять, поэтому, когда его открыли,
// день смотрится заново
export function startNewYear() {
  followNewYear()
  AppState.addEventListener('change', (state) => {
    if (state === 'active') checkNewYear()
  })
}
