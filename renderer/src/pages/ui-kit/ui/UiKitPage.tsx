import { useMemo, useState } from 'react'
import { applyTheme, Button, currentTheme, Text, THEMES, type Theme } from '@/shared/ui'
import { readTokens } from '../lib/readTokens'
import { Samples } from './Samples'
import { Tokens } from './Tokens'
import s from './UiKitPage.module.css'

// Витрина UI kit: все токены оформления и все компоненты во всех темах. Нужна, когда оформление меняют:
// правку токена или компонента видно сразу на всём наборе, без запуска самого мессенджера.
// Страница только для разработки: в сборку приложения не входит и к ядру не обращается
export function UiKitPage() {
  const [theme, setTheme] = useState<Theme>(currentTheme)
  // Значения токенов зависят от темы: после переключения читаем их заново
  const tokens = useMemo(() => readTokens(), [theme])

  // Тема меняется только на этой странице, по кругу: выбор не запоминается
  const next: Theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]
  const toggle = () => {
    applyTheme(next)
    setTheme(next)
  }

  return (
    <div className={s.root} data-testid="ui-kit" data-theme={theme} data-tokens={tokens.length}>
      <header className={s.head}>
        <div>
          <h1>UI kit</h1>
          <Text tone="muted">
            Всё, из чего собран вид окна: токены оформления и компоненты. Лежит в renderer/src/shared/ui, как его менять —
            в README.md там же.
          </Text>
        </div>
        <Button variant="soft" data-testid="kit-theme" onClick={toggle}>
          {'Тема: ' + theme + ' → ' + next}
        </Button>
      </header>

      <h2 className={s.title}>Компоненты</h2>
      <Samples />

      <h2 className={s.title}>Токены</h2>
      <Tokens tokens={tokens} />
    </div>
  )
}
