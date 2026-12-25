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

// Праздничный фон вместо фона темы: перелив и рисунок, которым замощено всё место. Угол — как в CSS
export interface Backdrop {
  angle: number
  stops: [color: string, at: number][]
  line: string
  ink: { color: string; opacity: number }
  stroke: number
  tile: [width: number, height: number]
}
export type Backdrops = Record<Theme, Backdrop>

function stored(): ThemeChoice {
  const value = localStorage.getItem(KEY)
  return value !== null && value in THEMES ? (value as Theme) : 'system'
}

interface Value {
  // Какая тема сейчас: «как в системе» здесь уже светлая или тёмная
  theme: Theme
  colors: Colors
  backdrop: Backdrop | null
  choice: ThemeChoice
  choose: (choice: ThemeChoice) => void
}

const Context = createContext<Value | null>(null)

export function ThemeProvider({ backdrops = null, children }: { backdrops?: Backdrops | null; children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(stored)
  const system = useColorScheme()
  const theme = choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice
  const colors = THEMES[theme]
  const backdrop = backdrops === null ? null : backdrops[theme]
  const choose = useCallback((next: ThemeChoice) => {
    if (next === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
    setChoice(next)
  }, [])
  const value = useMemo(() => ({ theme, colors, backdrop, choice, choose }), [theme, colors, backdrop, choice, choose])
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
