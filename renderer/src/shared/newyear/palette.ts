// Цвета новогоднего оформления: у каждой темы свои. Окно берёт их через свои стили, телефон — напрямую

export interface Look {
  // Небо: перелив под углом angle, у каждого цвета — место от 0 до 1
  sky: { angle: number; stops: [color: string, at: number][] }
  // Каким цветом закрашена страница у правого края, пока окно тянут (shared/ui/theme/tokens.css)
  edge: string
  // Узор на небе: цвет линий и их плотность
  ink: { color: string; opacity: number }
  // Сугроб: дальняя волна, ближняя и свет по её краю
  drift: [far: string, near: string, light: string]
  // Насколько плотен снег, от 0 до 1
  snow: number
  // Гирлянда: провод, шесть лампочек и сила их света
  wire: string
  bulbs: string[]
  glow: number
}

export const LOOKS: Record<'light' | 'dark' | 'manul' | 'busya', Look> = {
  light: {
    sky: { angle: 168, stops: [['#cbe2f4', 0], ['#b3d1eb', 0.48], ['#a2c0e2', 1]] },
    edge: '#abc9e7',
    ink: { color: '#ffffff', opacity: 0.55 },
    drift: ['#dcebf7', '#f3f9fd', '#ffffff'],
    snow: 1,
    wire: '#47617a',
    bulbs: ['#f5353f', '#f7a800', '#1fa463', '#2f7de1', '#e0499a', '#f77f1b'],
    glow: 0.75
  },
  dark: {
    sky: { angle: 168, stops: [['#0a101a', 0], ['#0d1625', 0.5], ['#13223a', 1]] },
    edge: '#101c30',
    ink: { color: '#ffffff', opacity: 0.07 },
    drift: ['#1b2b44', '#263851', '#3b5173'],
    snow: 0.72,
    wire: '#4d6580',
    bulbs: ['#ff5a5f', '#ffc53d', '#3ecf8e', '#4aa3ff', '#ff85c0', '#ff9f43'],
    glow: 0.9
  },
  manul: {
    sky: { angle: 168, stops: [['#f3e6d1', 0], ['#ead6bf', 0.46], ['#d8c5bd', 1]] },
    edge: '#e1cdbe',
    ink: { color: '#ffffff', opacity: 0.66 },
    drift: ['#f3e9dd', '#fdf8f1', '#ffffff'],
    snow: 1,
    wire: '#7c5d37',
    bulbs: ['#d93a2b', '#e9a100', '#4c8a3c', '#d9651a', '#c22f55', '#e9a100'],
    glow: 0.75
  },
  busya: {
    sky: { angle: 168, stops: [['#181b21', 0], ['#1f242c', 0.52], ['#2c3440', 1]] },
    edge: '#262c36',
    ink: { color: '#ffe2b5', opacity: 0.07 },
    drift: ['#323a47', '#3e4857', '#535f71'],
    snow: 0.62,
    wire: '#6f6048',
    bulbs: ['#ffc45e', '#ffb03b', '#ffd98c', '#ff9d2e', '#ffc45e', '#ffe0a3'],
    glow: 0.95
  }
}
