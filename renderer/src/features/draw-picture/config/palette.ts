// Цвета и толщины кисти. Это содержимое рисунка, а не оформление окна: в тёмной теме они те же

export interface PaletteColor {
  color: string
  title: string
}

export const COLORS: PaletteColor[] = [
  { color: '#1f1f1f', title: 'Чёрный' },
  { color: '#ffffff', title: 'Белый' },
  { color: '#8a8f98', title: 'Серый' },
  { color: '#e53935', title: 'Красный' },
  { color: '#fb8c00', title: 'Оранжевый' },
  { color: '#fdd835', title: 'Жёлтый' },
  { color: '#43a047', title: 'Зелёный' },
  { color: '#29b6f6', title: 'Голубой' },
  { color: '#1e5bd8', title: 'Синий' },
  { color: '#8e24aa', title: 'Фиолетовый' }
]

// Толщина в точках листа шириной 1280; на картинке побольше растёт вместе с ней. Ластик вдвое толще кисти
export interface BrushSize {
  id: 's' | 'm' | 'l'
  width: number
  title: string
}

export const SIZES: BrushSize[] = [
  { id: 's', width: 4, title: 'Тонкая' },
  { id: 'm', width: 10, title: 'Средняя' },
  { id: 'l', width: 24, title: 'Толстая' }
]

export const ERASER_SCALE = 2
