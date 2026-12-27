// Этот файл пишет scripts/phonekit.js из renderer/src/shared/ui. Руками не править
export interface Wallpaper {
  angle: number
  stops: [string, number][]
}

export interface Colors {
  dark: boolean
  presenceOnline: string
  presenceAway: string
  presenceBusy: string
  presenceDnd: string
  bg: string
  text: string
  textMuted: string
  border: string
  field: string
  hover: string
  accent: string
  accentFill: string
  accentSoft: string
  onAccent: string
  selected: string
  onSelected: string
  bubbleIn: string
  bubbleOut: string
  bubbleMetaIn: string
  bubbleMetaOut: string
  bubbleRead: string
  author: string
  danger: string
  warning: string
  successFill: string
  service: string
  scrim: string
  onDark: string
  readOnDark: string
  stage: string
  overlayDrawer: string
  overlayDialog: string
  overlayLightbox: string
  overlayDrop: string
  overlayDropReady: string
  qrInk: string
  qrPaper: string
  found: string
  foundCurrent: string
  onFoundCurrent: string
  scroll: string
  shadow: string
  shadowStrong: string
  wallpaper: Wallpaper
  wallpaperDot: string
  wallpaperDim: string
}

export type Theme = 'light' | 'dark' | 'manul' | 'busya'

export const THEMES: Record<Theme, Colors> = {
  light: {
    dark: false,
    presenceOnline: '#2fbf5b',
    presenceAway: '#f2b400',
    presenceBusy: '#f07c1b',
    presenceDnd: '#e5383b',
    bg: '#ffffff',
    text: '#0f1419',
    textMuted: '#656e78',
    border: '#e4e7ea',
    field: '#f1f3f5',
    hover: '#f2f4f6',
    accent: '#3390ec',
    accentFill: '#1477d8',
    accentSoft: 'rgba(51, 144, 236, 0.12)',
    onAccent: '#ffffff',
    selected: '#1477d8',
    onSelected: '#ffffff',
    bubbleIn: '#ffffff',
    bubbleOut: '#eeffde',
    bubbleMetaIn: '#63717f',
    bubbleMetaOut: '#40783d',
    bubbleRead: '#1a7fe0',
    author: '62% 38%',
    danger: '#d93025',
    warning: '#a36200',
    successFill: '#2f9e4f',
    service: 'rgba(0, 0, 0, 0.32)',
    scrim: 'rgba(0, 0, 0, 0.45)',
    onDark: '#ffffff',
    readOnDark: '#6cc8ff',
    stage: '#0b1016',
    overlayDrawer: 'rgba(0, 0, 0, 0.4)',
    overlayDialog: 'rgba(0, 0, 0, 0.45)',
    overlayLightbox: 'rgba(0, 0, 0, 0.88)',
    overlayDrop: 'rgba(255, 255, 255, 0.86)',
    overlayDropReady: 'rgba(236, 245, 253, 0.9)',
    qrInk: '#000000',
    qrPaper: '#ffffff',
    found: 'rgba(255, 196, 0, 0.42)',
    foundCurrent: '#ff9f0a',
    onFoundCurrent: '#1b1b1b',
    scroll: 'rgba(0, 0, 0, 0.2)',
    shadow: 'rgba(16, 35, 47, 0.16)',
    shadowStrong: 'rgba(0, 0, 0, 0.35)',
    wallpaper: {
      angle: 135,
      stops: [
        [
          '#d3deb4',
          0
        ],
        [
          '#bdd6a9',
          0.32
        ],
        [
          '#a8cfb1',
          0.66
        ],
        [
          '#96c7ba',
          1
        ]
      ]
    },
    wallpaperDot: 'rgba(255, 255, 255, 0.22)',
    wallpaperDim: 'rgba(0, 0, 0, 0)'
  },
  dark: {
    dark: true,
    presenceOnline: '#2fbf5b',
    presenceAway: '#f2b400',
    presenceBusy: '#f07c1b',
    presenceDnd: '#e5383b',
    bg: '#17212b',
    text: '#f5f5f5',
    textMuted: '#8899aa',
    border: '#0f1820',
    field: '#242f3d',
    hover: '#202b36',
    accent: '#64b5ef',
    accentFill: '#247ac2',
    accentSoft: 'rgba(100, 181, 239, 0.14)',
    onAccent: '#ffffff',
    selected: '#2b5278',
    onSelected: '#ffffff',
    bubbleIn: '#182533',
    bubbleOut: '#2b5278',
    bubbleMetaIn: '#8595a2',
    bubbleMetaOut: '#abcbe6',
    bubbleRead: '#55e0ff',
    author: '62% 70%',
    danger: '#ec6a5e',
    warning: '#e6bd70',
    successFill: '#2f9e4f',
    service: 'rgba(22, 33, 44, 0.88)',
    scrim: 'rgba(0, 0, 0, 0.45)',
    onDark: '#ffffff',
    readOnDark: '#6cc8ff',
    stage: '#0b1016',
    overlayDrawer: 'rgba(0, 0, 0, 0.4)',
    overlayDialog: 'rgba(0, 0, 0, 0.45)',
    overlayLightbox: 'rgba(0, 0, 0, 0.88)',
    overlayDrop: 'rgba(23, 33, 43, 0.88)',
    overlayDropReady: 'rgba(27, 45, 63, 0.92)',
    qrInk: '#000000',
    qrPaper: '#ffffff',
    found: 'rgba(255, 196, 0, 0.32)',
    foundCurrent: '#f5a524',
    onFoundCurrent: '#111111',
    scroll: 'rgba(255, 255, 255, 0.18)',
    shadow: 'rgba(0, 0, 0, 0.35)',
    shadowStrong: 'rgba(0, 0, 0, 0.35)',
    wallpaper: {
      angle: 135,
      stops: [
        [
          '#0e1621',
          0
        ],
        [
          '#0f1a26',
          1
        ]
      ]
    },
    wallpaperDot: 'rgba(255, 255, 255, 0.04)',
    wallpaperDim: 'rgba(0, 0, 0, 0.38)'
  },
  manul: {
    dark: false,
    presenceOnline: '#2fbf5b',
    presenceAway: '#f2b400',
    presenceBusy: '#f07c1b',
    presenceDnd: '#e5383b',
    bg: '#fbf8f2',
    text: '#2a2219',
    textMuted: '#73685c',
    border: '#e9e0d2',
    field: '#f3ece0',
    hover: '#f5efe5',
    accent: '#94640f',
    accentFill: '#9d6d19',
    accentSoft: 'rgba(162, 113, 26, 0.13)',
    onAccent: '#ffffff',
    selected: '#9d6d19',
    onSelected: '#ffffff',
    bubbleIn: '#ffffff',
    bubbleOut: '#f7ebcd',
    bubbleMetaIn: '#796d5f',
    bubbleMetaOut: '#7d5e22',
    bubbleRead: '#1a7fe0',
    author: '55% 36%',
    danger: '#c63f2e',
    warning: '#9a5a06',
    successFill: '#5d8f39',
    service: 'rgba(74, 58, 38, 0.38)',
    scrim: 'rgba(0, 0, 0, 0.45)',
    onDark: '#ffffff',
    readOnDark: '#6cc8ff',
    stage: '#0b1016',
    overlayDrawer: 'rgba(0, 0, 0, 0.4)',
    overlayDialog: 'rgba(0, 0, 0, 0.45)',
    overlayLightbox: 'rgba(0, 0, 0, 0.88)',
    overlayDrop: 'rgba(251, 248, 242, 0.86)',
    overlayDropReady: 'rgba(247, 235, 205, 0.9)',
    qrInk: '#000000',
    qrPaper: '#ffffff',
    found: 'rgba(255, 190, 0, 0.45)',
    foundCurrent: '#f08c00',
    onFoundCurrent: '#1b1b1b',
    scroll: 'rgba(74, 58, 38, 0.22)',
    shadow: 'rgba(74, 58, 38, 0.16)',
    shadowStrong: 'rgba(0, 0, 0, 0.35)',
    wallpaper: {
      angle: 135,
      stops: [
        [
          '#ece2cc',
          0
        ],
        [
          '#e0d3b6',
          0.34
        ],
        [
          '#d3c4a4',
          0.68
        ],
        [
          '#c7b693',
          1
        ]
      ]
    },
    wallpaperDot: 'rgba(255, 255, 255, 0.24)',
    wallpaperDim: 'rgba(0, 0, 0, 0)'
  },
  busya: {
    dark: true,
    presenceOnline: '#2fbf5b',
    presenceAway: '#f2b400',
    presenceBusy: '#f07c1b',
    presenceDnd: '#e5383b',
    bg: '#22262c',
    text: '#f2f2f4',
    textMuted: '#949ba6',
    border: '#181b20',
    field: '#2d323a',
    hover: '#2a2e35',
    accent: '#f2ab3c',
    accentFill: '#e39a2b',
    accentSoft: 'rgba(242, 171, 60, 0.14)',
    onAccent: '#1d2025',
    selected: '#414a58',
    onSelected: '#ffffff',
    bubbleIn: '#2c3139',
    bubbleOut: '#47505f',
    bubbleMetaIn: '#9aa1aa',
    bubbleMetaOut: '#e7bd75',
    bubbleRead: '#6cc8ff',
    author: '62% 70%',
    danger: '#ef6c60',
    warning: '#f3b957',
    successFill: '#3e9b5c',
    service: 'rgba(29, 32, 37, 0.88)',
    scrim: 'rgba(0, 0, 0, 0.45)',
    onDark: '#ffffff',
    readOnDark: '#6cc8ff',
    stage: '#0b1016',
    overlayDrawer: 'rgba(0, 0, 0, 0.4)',
    overlayDialog: 'rgba(0, 0, 0, 0.45)',
    overlayLightbox: 'rgba(0, 0, 0, 0.88)',
    overlayDrop: 'rgba(34, 38, 44, 0.88)',
    overlayDropReady: 'rgba(66, 56, 38, 0.92)',
    qrInk: '#000000',
    qrPaper: '#ffffff',
    found: 'rgba(255, 196, 0, 0.32)',
    foundCurrent: '#f5a524',
    onFoundCurrent: '#111111',
    scroll: 'rgba(255, 255, 255, 0.18)',
    shadow: 'rgba(0, 0, 0, 0.38)',
    shadowStrong: 'rgba(0, 0, 0, 0.35)',
    wallpaper: {
      angle: 135,
      stops: [
        [
          '#1a1d22',
          0
        ],
        [
          '#1e2228',
          0.5
        ],
        [
          '#23272e',
          1
        ]
      ]
    },
    wallpaperDot: 'rgba(255, 255, 255, 0.04)',
    wallpaperDim: 'rgba(0, 0, 0, 0.38)'
  }
}

export const fontSize = {
  '2xs': 11,
  xs: 12,
  s: 13,
  m: 14,
  l: 15,
  xl: 16,
  '2xl': 18,
  '3xl': 24,
  jumbo: 34
}

export const radius = {
  s: 8,
  m: 10,
  l: 12,
  xl: 14,
  bubble: 15,
  pill: 999
}

export const space = {
  '2xs': 2,
  xs: 4,
  s: 8,
  m: 12,
  l: 16,
  xl: 24
}

export const size = {
  control: 40,
  'control-l': 48,
  bar: 56,
  'list-item': 66,
  'menu-item': 38,
  sidebar: 340,
  drawer: 300
}
