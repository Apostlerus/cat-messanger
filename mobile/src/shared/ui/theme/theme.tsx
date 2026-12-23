// Тема оформления: те же четыре, что на компьютере, или «как в системе». Выбор хранится на этом телефоне
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { StatusBar, useColorScheme } from 'react-native'
import { t } from '@/shared/lang'
import { fontSize, THEMES, type Colors, type Theme } from './tokens'

export type ThemeChoice = Theme | 'system'

export const THEME_TITLES: Record<ThemeChoice, string> = {
  system: t('Как в системе'),
  light: t('Светлая'),
  dark: t('Тёмная'),
  manul: t('Манул'),
  busya: t('Буся')
}

const KEY = 'messenger.theme'

function stored(): ThemeChoice {
  const value = localStorage.getItem(KEY)
  return value !== null && value in THEMES ? (value as Theme) : 'system'
}

const Context = createContext<{ colors: Colors; choice: ThemeChoice; choose: (choice: ThemeChoice) => void } | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(stored)
  const system = useColorScheme()
  const colors = THEMES[choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice]
  const choose = useCallback((next: ThemeChoice) => {
    if (next === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
    setChoice(next)
  }, [])
  const value = useMemo(() => ({ colors, choice, choose }), [colors, choice, choose])
  return (
    <Context.Provider value={value}>
      <StatusBar barStyle={colors.dark ? 'light-content' : 'dark-content'} />
      {children}
    </Context.Provider>
  )
}

export function useTheme() {
  const value = useContext(Context)
  if (value === null) throw new Error('Компонент стоит вне ThemeProvider')
  return value
}

export const useColors = () => useTheme().colors

// Размер шрифта. Экран телефона держат дальше и мельче точкой, поэтому всё на две точки крупнее, чем на компьютере
export const font = (name: keyof typeof fontSize) => fontSize[name] + 2
