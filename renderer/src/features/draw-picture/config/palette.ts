// Цвета и толщины кисти. Это содержимое рисунка, а не оформление окна: в тёмной теме они те же

import { t } from '@/shared/lang'

export interface PaletteColor {
  color: string
  title: string
}

export const COLORS: PaletteColor[] = [
  { color: '#1f1f1f', title: t('Чёрный') },
  { color: '#ffffff', title: t('Белый') },
  { color: '#8a8f98', title: t('Серый') },
  { color: '#e53935', title: t('Красный') },
  { color: '#fb8c00', title: t('Оранжевый') },
  { color: '#fdd835', title: t('Жёлтый') },
  { color: '#43a047', title: t('Зелёный') },
  { color: '#29b6f6', title: t('Голубой') },
  { color: '#1e5bd8', title: t('Синий') },
  { color: '#8e24aa', title: t('Фиолетовый') }
]

// Толщина в точках листа шириной 1280; на картинке побольше растёт вместе с ней. Ластик вдвое толще кисти
export interface BrushSize {
  id: 's' | 'm' | 'l'
  width: number
  title: string
}

export const SIZES: BrushSize[] = [
  { id: 's', width: 4, title: t('Тонкая') },
  { id: 'm', width: 10, title: t('Средняя') },
  { id: 'l', width: 24, title: t('Толстая') }
]

export const ERASER_SCALE = 2
