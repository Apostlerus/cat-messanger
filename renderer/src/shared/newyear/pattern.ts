// Новогодний узор на обоях: рисунки одной линией, как у обоев Telegram. Плитка сходится сама с собой по всем сторонам.
//
// Рисунок — это путь SVG вокруг точки (0, 0). Окну плитка нужна картинкой, а телефону — одним путём: там каждый
// отдельный элемент SVG стоит дорого
import { at } from './svg'

export const TILE: [width: number, height: number] = [540, 510]
const COLUMNS = 6
const ROWS = 6

interface Spot {
  x: number
  y: number
  turn: number
  scale: number
}

// Сколько чисел берёт команда пути. Других в рисунках нет
const TAKES: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, A: 7 }

// Уменьшить рисунок, повернуть и поставить в точку
function place(d: string, { x, y, turn, scale }: Spot): string {
  const cos = Math.cos((turn * Math.PI) / 180) * scale
  const sin = Math.sin((turn * Math.PI) / 180) * scale
  const to = (px: number, py: number) => at(x + px * cos - py * sin) + ' ' + at(y + px * sin + py * cos)
  // Где перо сейчас и откуда начат контур, в координатах самого рисунка
  let [cx, cy, sx, sy] = [0, 0, 0, 0]
  return d.replace(/([a-z])([^a-z]*)/gi, (_, name: string, rest: string) => {
    const kind = name.toUpperCase()
    if (kind === 'Z') {
      ;[cx, cy] = [sx, sy]
      return 'Z'
    }
    const numbers = (rest.match(/-?(?:\d*\.)?\d+/g) ?? []).map(Number)
    let out = ''
    for (let i = 0; i < numbers.length; i += TAKES[kind]) {
      const own = numbers.slice(i, i + TAKES[kind])
      const [ox, oy] = name === kind ? [0, 0] : [cx, cy]
      const ex = kind === 'V' ? cx : ox + own[kind === 'H' ? 0 : own.length - 2]
      const ey = kind === 'H' ? cy : oy + own[own.length - 1]
      if (kind === 'C') out += 'C' + to(ox + own[0], oy + own[1]) + ' ' + to(ox + own[2], oy + own[3]) + ' ' + to(ex, ey)
      else if (kind === 'A') out += 'A' + [at(own[0] * scale), at(own[1] * scale), at(own[2] + turn), own[3], own[4]].join(' ') + ' ' + to(ex, ey)
      else out += (kind === 'M' ? 'M' : 'L') + to(ex, ey)
      ;[cx, cy] = [ex, ey]
      if (kind === 'M') [sx, sy] = [ex, ey]
    }
    return out
  })
}

const oval = (x: number, y: number, rx: number, ry: number, turn = 0) => place(`M${-rx} 0A${rx} ${ry} 0 1 1 ${rx} 0A${rx} ${ry} 0 1 1 ${-rx} 0Z`, { x, y, turn, scale: 1 })
const circle = (x: number, y: number, r: number) => oval(x, y, r, r)
// Лучи: одно и то же по кругу
const rays = (count: number, d: string) => Array.from({ length: count }, (_, i) => place(d, { x: 0, y: 0, turn: (360 / count) * i, scale: 1 })).join('')

const doodles = () => ({
  flake: rays(6, 'M0 0V-21M-5 -17L0 -12L5 -17M-4.5 -9L0 -4.5L4.5 -9'),
  star: rays(6, 'M0 -4V-15M-3 -12L0 -15L3 -12') + circle(0, 0, 3),
  tree: 'M0 -23L10 -9H5L15 5H8L19 19H-19L-8 5H-15L-5 -9H-10ZM-4 19V25H4V19M-4 -2h.1M4 3h.1M-6 12h.1M6 13h.1',
  ball: circle(0, 5, 15) + 'M-4 -10V-15H4V-10M0 -15a4 4 0 1 1 3 -4M-14.5 1C-6 6 6 6 14.5 1M-14 10C-6 15 6 15 14 10',
  bell: 'M-15 12C-10 7 -11 -2 -9 -8C-7 -15 7 -15 9 -8C11 -2 10 7 15 12ZM-4 12a4 4 0 0 0 8 0M0 -13V-18M-7 -20C-3 -24 0 -20 0 -18C0 -20 3 -24 7 -20',
  mandarin: 'M-17 4C-17 -8 -8 -12 0 -11C8 -12 17 -8 17 4C17 14 8 19 0 19C-8 19 -17 14 -17 4ZM0 -11C-1 -15 0 -18 2 -20M2 -14C6 -22 14 -22 18 -19C15 -13 8 -11 2 -14ZM-9 3h.1M-5 11h.1M7 9h.1',
  cane: 'M-10 22V-8A11 11 0 0 1 12 -8V-4A3.5 3.5 0 0 1 5 -4V-8A4 4 0 0 0 -3 -8V22A3.5 3.5 0 0 1 -10 22ZM-10 14L-3 9M-10 4L-3 -1M-9 -11L-2 -11M4 -19L3 -12',
  gift: 'M-16 -4H16V18H-16ZM-19 -11H19V-4H-19ZM0 -11V18M0 -11C-4 -21 -14 -21 -13 -15C-12 -11 -5 -11 0 -11C5 -11 12 -11 13 -15C14 -21 4 -21 0 -11Z',
  paw: 'M-10 9C-10 2 -5 -2 0 -2C5 -2 10 2 10 9C10 15 4 13 0 13C-4 13 -10 15 -10 9Z' + oval(-12, -4, 3.6, 5, -20) + oval(-4.5, -11, 3.6, 5.2) + oval(4.5, -11, 3.6, 5.2) + oval(12, -4, 3.6, 5, 20),
  fish: 'M-20 0C-12 -12 6 -12 14 0C6 12 -12 12 -20 0ZM14 0L23 -8V8ZM-12 -2h.1M-5 -7C-2 -3 -2 3 -5 7M2 -4L6 0L2 4',
  mitten: 'M-10 14V-4C-10 -20 12 -20 12 -4V0C16 -7 22 -4 20 2C18 8 14 9 12 14ZM-12 14H14V21H-12ZM-3 -3L5 5M5 -3L-3 5',
  cat: 'M-19 4C-23 -4 -20 -10 -13 -9C-8 -13 8 -13 13 -9C20 -10 23 -4 19 4C21 14 10 20 0 20C-10 20 -21 14 -19 4ZM-12 1L-5 4M12 1L5 4M-3 9L0 11L3 9M-3 15C-1 13 1 13 3 15M-11 -11C-9 -22 4 -27 14 -20M11 -11C11 -15 12 -18 14 -20' + circle(17, -18, 3.2),
  sparkler: 'M-14 22L0 0' + rays(8, 'M0 -6V-13') + 'M6 -14h.1M14 -6h.1M-13 -9h.1M13 8h.1',
  glass: 'M-7 -20H7C9 -6 5 2 0 2C-5 2 -9 -6 -7 -20ZM0 2V19M-7 20H7M-6.5 -11H6.5M-1 -5h.1M2 -1h.1',
  snowman: circle(0, 10, 11) + circle(0, -7, 7.5) + 'M-3 -9h.1M3 -9h.1M0 -6L7 -4.5M-5 -14L-4 -21H4L5 -14M-8 -14H8M0 7h.1M0 12h.1',
  cup: 'M-13 -6H9V8C9 14 5 17 -2 17C-9 17 -13 14 -13 8ZM9 -2C18 -4 18 9 9 8M-7 -11C-10 -15 -4 -17 -7 -21M2 -11C-1 -15 5 -17 2 -21'
})

// Что стоит в клетках плитки: соседи разные, снежинки разбросаны ровно
const ORDER: (keyof ReturnType<typeof doodles>)[] = [
  ...(['flake', 'cat', 'ball', 'star', 'gift', 'cane'] as const),
  ...(['mandarin', 'flake', 'tree', 'fish', 'bell', 'paw'] as const),
  ...(['star', 'cane', 'snowman', 'flake', 'cup', 'ball'] as const),
  ...(['mitten', 'sparkler', 'paw', 'mandarin', 'star', 'tree'] as const),
  ...(['fish', 'gift', 'flake', 'glass', 'cat', 'flake'] as const),
  ...(['bell', 'star', 'mitten', 'cane', 'mandarin', 'snowman'] as const)
]
// Как рисунок повёрнут и насколько сдвинут от середины клетки: иначе видна сетка
const TURN = [-14, 10, -12, 0, 14, 18, -10, 0, -6, -20, 16, 22, 0, -18, 8, 6, 4, -8, 14, 0, -16, 12, 10, -10, 18, -12, 0, 14, -8, 5, -16, 0, 20, 12, 6, -6]
const SHIFT = [[4, -8], [-5, 6], [6, 3], [0, -6], [-7, 5], [3, -3], [-6, 4], [5, -7], [0, 5], [8, -2], [-4, -8], [2, 6]]
// Ближе этого к краю плитки рисунок заходит на соседнюю и повторяется с другой её стороны
const OVER = 32

function layout(): { d: string; spot: Spot }[] {
  const drawings = doodles()
  const [width, height] = TILE
  const [cellWidth, cellHeight] = [width / COLUMNS, height / ROWS]
  return ORDER.flatMap((name, n) => {
    const row = Math.floor(n / COLUMNS)
    const [dx, dy] = SHIFT[n % SHIFT.length]
    // Ряды стоят в шахматном порядке
    const x = (n % COLUMNS) * cellWidth + cellWidth / 2 + (row % 2) * (cellWidth / 2) + dx
    const y = row * cellHeight + cellHeight / 2 + dy
    const alongX = x > width - OVER ? [0, -width] : x < OVER ? [0, width] : [0]
    const alongY = y > height - OVER ? [0, -height] : y < OVER ? [0, height] : [0]
    const scale = name === 'star' ? 0.86 : 0.98
    const drawn = alongX.flatMap((ax) => alongY.map((ay) => ({ d: drawings[name], spot: { x: x + ax, y: y + ay, turn: TURN[n], scale } })))
    // Между рисунками — редкие искры
    if (n % 4 !== 1) return drawn
    return [...drawn, { d: 'M0 -4V4M-4 0H4', spot: { x: (x + cellWidth / 2) % width, y: (y + cellHeight * 0.42) % height, turn: 0, scale: 1 } }]
  })
}

// Вид линий узора: одинаковый у окна и у телефона
export const STROKE = 2

export function patternTile({ color, opacity }: { color: string; opacity: number }): string {
  const drawn = layout()
    .map(({ d, spot }) => `<path transform="translate(${at(spot.x)} ${at(spot.y)}) rotate(${spot.turn}) scale(${spot.scale})" d="${d}"/>`)
    .join('')
  const [width, height] = TILE
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${drawn}</g></svg>`
}

export const patternPath = () =>
  layout()
    .map(({ d, spot }) => place(d, spot))
    .join('')
