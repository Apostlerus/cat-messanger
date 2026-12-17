import { type Theme, type ThemeChoice } from '../theme/theme'
import s from './ThemeSwatch.module.css'

// Маленький образец темы: её фон, свой пузырь и главный цвет. Рисуется цветами самой темы (data-theme на
// образце), а не той, что сейчас у окна. «Как в Windows» — пополам светлая и тёмная
export function ThemeSwatch({ theme }: { theme: ThemeChoice }) {
  if (theme === 'system') {
    return (
      <span className={s.root} aria-hidden="true">
        <Half theme="light" />
        <Half theme="dark" right />
      </span>
    )
  }
  return (
    <span className={s.root} data-theme={theme} aria-hidden="true">
      <span className={s.bubble} />
      <span className={s.dot} />
    </span>
  )
}

function Half({ theme, right = false }: { theme: Theme; right?: boolean }) {
  return (
    <span className={right ? s.right : s.left} data-theme={theme}>
      <span className={s.bubble} />
    </span>
  )
}
