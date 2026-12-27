// Этот файл пишет scripts/phonekit.js из renderer/src/shared/ui. Руками не править
import { t } from '@/shared/lang'

// Перелив: под углом angle, как в CSS, или кругами от точки from (доли ширины и высоты)
export interface Sheen {
  angle?: number
  from?: [x: number, y: number]
  stops: [color: string, at: number][]
}
// Рисунок, которым замощено всё место. line — толщина контура; нет — он залит
export interface Drawing {
  d: string
  tile: [width: number, height: number]
  color: string
  line?: number
}

export type PaperId = 'theme' | 'sea' | 'sunset' | 'lavender' | 'mint' | 'night' | 'paws' | 'plain'
export const PAPER_TITLES: Record<PaperId, string> = {
  theme: t('Как у темы'),
  sea: t('Море'),
  sunset: t('Закат'),
  lavender: t('Лаванда'),
  mint: t('Мята'),
  night: t('Ночь'),
  paws: t('Лапки'),
  plain: t('Без узора')
}

// Вид в светлой и в тёмной теме. Перелив null — как у темы, цвет рисунка null — её точки
interface Look {
  sheen: Sheen | null
  drawing: (Omit<Drawing, 'color'> & { color: string | null }) | null
}
export const PAPERS: Record<PaperId, { light: Look; dark: Look }> = {
  theme: {
    light: {
      sheen: null,
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    },
    dark: {
      sheen: null,
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    }
  },
  sea: {
    light: {
      sheen: {
        angle: 160,
        stops: [
          ['#cfe7f6', 0],
          ['#a9d4ef', 0.45],
          ['#8cc0e6', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    },
    dark: {
      sheen: {
        angle: 160,
        stops: [
          ['#0f2232', 0],
          ['#123047', 0.45],
          ['#163a57', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    }
  },
  sunset: {
    light: {
      sheen: {
        angle: 160,
        stops: [
          ['#fde2c4', 0],
          ['#f8c3b1', 0.5],
          ['#e9a9bf', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    },
    dark: {
      sheen: {
        angle: 160,
        stops: [
          ['#2e1f24', 0],
          ['#3a2230', 0.5],
          ['#44253c', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    }
  },
  lavender: {
    light: {
      sheen: {
        angle: 150,
        stops: [
          ['#e6defa', 0],
          ['#d3c7f2', 0.5],
          ['#c1b3ea', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    },
    dark: {
      sheen: {
        angle: 150,
        stops: [
          ['#1f1b2e', 0],
          ['#282239', 0.5],
          ['#2f2845', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    }
  },
  mint: {
    light: {
      sheen: {
        angle: 150,
        stops: [
          ['#dcf3e8', 0],
          ['#bfe8d6', 0.5],
          ['#a3dcc6', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    },
    dark: {
      sheen: {
        angle: 150,
        stops: [
          ['#13241f', 0],
          ['#162e27', 0.5],
          ['#1a372f', 1]
        ]
      },
      drawing: {
        d: 'M9.4 11a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z',
        tile: [22, 22],
        color: null
      }
    }
  },
  night: {
    light: {
      sheen: {
        from: [0.7, 0.2],
        stops: [
          ['#4b5f8c', 0],
          ['#2c3a5e', 0.55],
          ['#1c2541', 1]
        ]
      },
      drawing: {
        d: 'M17.35 20.5a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z',
        tile: [37, 41],
        color: 'rgba(255, 255, 255, 0.3)'
      }
    },
    dark: {
      sheen: {
        from: [0.7, 0.2],
        stops: [
          ['#26324d', 0],
          ['#161e31', 0.55],
          ['#0c111d', 1]
        ]
      },
      drawing: {
        d: 'M17.35 20.5a1.15 1.15 0 1 0 2.3 0a1.15 1.15 0 1 0 -2.3 0Z',
        tile: [37, 41],
        color: 'rgba(255, 255, 255, 0.3)'
      }
    }
  },
  paws: {
    light: {
      sheen: null,
      drawing: {
        d: 'M24.24 40.18a8 6.5 -18 1 0 15.22 -4.94a8 6.5 -18 1 0 -15.22 4.94ZM17.35 31.91a3 3 -18 1 0 5.7 -1.86a3 3 -18 1 0 -5.7 1.86ZM20.85 25.51a3.2 3.2 -18 1 0 6.08 -1.98a3.2 3.2 -18 1 0 -6.08 1.98ZM27.51 23.35a3.2 3.2 -18 1 0 6.08 -1.98a3.2 3.2 -18 1 0 -6.08 1.98ZM34.47 26.34a3 3 -18 1 0 5.7 -1.86a3 3 -18 1 0 -5.7 1.86ZM78.25 88.23a8 6.5 24 1 0 14.62 6.5a8 6.5 24 1 0 -14.62 -6.5ZM78.67 77.47a3 3 24 1 0 5.48 2.44a3 3 24 1 0 -5.48 -2.44ZM85.54 75.05a3.2 3.2 24 1 0 5.84 2.6a3.2 3.2 24 1 0 -5.84 -2.6ZM91.94 77.9a3.2 3.2 24 1 0 5.84 2.6a3.2 3.2 24 1 0 -5.84 -2.6ZM95.11 84.79a3 3 24 1 0 5.48 2.44a3 3 24 1 0 -5.48 -2.44Z',
        tile: [120, 120],
        color: 'rgba(255, 255, 255, 0.28)'
      }
    },
    dark: {
      sheen: null,
      drawing: {
        d: 'M24.24 40.18a8 6.5 -18 1 0 15.22 -4.94a8 6.5 -18 1 0 -15.22 4.94ZM17.35 31.91a3 3 -18 1 0 5.7 -1.86a3 3 -18 1 0 -5.7 1.86ZM20.85 25.51a3.2 3.2 -18 1 0 6.08 -1.98a3.2 3.2 -18 1 0 -6.08 1.98ZM27.51 23.35a3.2 3.2 -18 1 0 6.08 -1.98a3.2 3.2 -18 1 0 -6.08 1.98ZM34.47 26.34a3 3 -18 1 0 5.7 -1.86a3 3 -18 1 0 -5.7 1.86ZM78.25 88.23a8 6.5 24 1 0 14.62 6.5a8 6.5 24 1 0 -14.62 -6.5ZM78.67 77.47a3 3 24 1 0 5.48 2.44a3 3 24 1 0 -5.48 -2.44ZM85.54 75.05a3.2 3.2 24 1 0 5.84 2.6a3.2 3.2 24 1 0 -5.84 -2.6ZM91.94 77.9a3.2 3.2 24 1 0 5.84 2.6a3.2 3.2 24 1 0 -5.84 -2.6ZM95.11 84.79a3 3 24 1 0 5.48 2.44a3 3 24 1 0 -5.48 -2.44Z',
        tile: [120, 120],
        color: 'rgba(255, 255, 255, 0.08)'
      }
    }
  },
  plain: {
    light: {
      sheen: {
        angle: 180,
        stops: [
          ['#e4e9ee', 0],
          ['#e4e9ee', 1]
        ]
      },
      drawing: null
    },
    dark: {
      sheen: {
        angle: 180,
        stops: [
          ['#10161d', 0],
          ['#10161d', 1]
        ]
      },
      drawing: null
    }
  }
}
