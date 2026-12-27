// Тема оформления: те же четыре, что на компьютере, или «как в системе», и фон чата. Выбор хранится на этом телефоне
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { StatusBar, useColorScheme } from 'react-native'
import { t } from '@/shared/lang'
import { PAPERS, type Drawing, type PaperId, type Sheen } from './papers'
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
// Названия те же, что у окна на компьютере (theme/wallpaper.ts). Только картинка здесь — файл, а не строка
const WALLPAPER_KEY = 'kot.wallpaper'
const PICTURE_KEY = 'kot.wallpaper.image'

// Фон чата: перелив и рисунок, которым замощено всё место
export interface Paper {
  sheen: Sheen
  drawing: Drawing | null
}
// Праздничный фон вместо фона темы, у каждой темы свой
export type Festive = Record<Theme, Paper>
export type WallpaperId = PaperId | 'custom'

function stored(): ThemeChoice {
  const value = localStorage.getItem(KEY)
  return value !== null && value in THEMES ? (value as Theme) : 'system'
}

function storedWallpaper(): { id: WallpaperId; picture: string | null } {
  const picture = localStorage.getItem(PICTURE_KEY)
  const id = localStorage.getItem(WALLPAPER_KEY)
  if (id === 'custom') return { id: picture === null ? 'theme' : 'custom', picture }
  return { id: id !== null && id in PAPERS ? (id as PaperId) : 'theme', picture }
}

interface Value {
  // Какая тема сейчас: «как в системе» здесь уже светлая или тёмная
  theme: Theme
  colors: Colors
  choice: ThemeChoice
  choose: (choice: ThemeChoice) => void
  // Какой фон чата выбран, и адрес своей картинки: она помнится, даже когда выбран готовый
  wallpaper: WallpaperId
  picture: string | null
  chooseWallpaper: (id: WallpaperId, picture?: string) => void
  // Как готовый фон выглядит в нынешней теме
  paper: (id: PaperId) => Paper
}

const Context = createContext<Value | null>(null)

export function ThemeProvider({ festive = null, children }: { festive?: Festive | null; children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(stored)
  const [{ id: wallpaper, picture }, setWallpaper] = useState(storedWallpaper)
  const system = useColorScheme()
  const theme = choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice
  const colors = THEMES[theme]
  const choose = useCallback((next: ThemeChoice) => {
    if (next === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
    setChoice(next)
  }, [])
  const chooseWallpaper = useCallback((id: WallpaperId, chosen?: string) => {
    if (chosen !== undefined) localStorage.setItem(PICTURE_KEY, chosen)
    if (id === 'theme') localStorage.removeItem(WALLPAPER_KEY)
    else localStorage.setItem(WALLPAPER_KEY, id)
    setWallpaper((now) => ({ id, picture: chosen ?? now.picture }))
  }, [])
  const paper = useMemo(() => {
    const made = new Map<PaperId, Paper>()
    return (id: PaperId) => {
      const ready = made.get(id)
      if (ready !== undefined) return ready
      const { sheen, drawing } = PAPERS[id][colors.dark ? 'dark' : 'light']
      const next = id === 'theme' && festive !== null ? festive[theme] : { sheen: sheen ?? colors.wallpaper, drawing: drawing === null ? null : { ...drawing, color: drawing.color ?? colors.wallpaperDot } }
      made.set(id, next)
      return next
    }
  }, [theme, colors, festive])
  const value = useMemo(() => ({ theme, colors, choice, choose, wallpaper, picture, chooseWallpaper, paper }), [theme, colors, choice, choose, wallpaper, picture, chooseWallpaper, paper])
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
