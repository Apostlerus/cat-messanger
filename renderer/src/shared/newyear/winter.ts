// Зима: снег, сугроб, гирлянда и вспышки салюта. Всё, что повторяется, сходится само с собой по краям
import { at } from './svg'

const svg = (width: number, height: number, inside: string, more = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"${more}>${inside}</svg>`

// ------------------------------------------------------------------ снег

export interface SnowLayer {
  // Сторона плитки, сколько на ней хлопьев и какие они
  size: number
  count: number
  from: number
  to: number
  opacity: number
  seed: number
  // За сколько секунд хлопья проходят плитку сверху вниз и за сколько — из стороны в сторону
  fall: number
  sway: number
}

// Дальний снег мелкий и медленный, ближний крупный и быстрый
export const SNOW: SnowLayer[] = [
  { size: 380, count: 15, from: 0.9, to: 1.5, opacity: 0.75, seed: 7, fall: 24, sway: 9 },
  { size: 440, count: 13, from: 1.7, to: 2.4, opacity: 0.9, seed: 21, fall: 18, sway: 7 },
  { size: 520, count: 9, from: 2.7, to: 3.7, opacity: 0.95, seed: 5, fall: 14, sway: 5.5 }
]
// На сколько точек хлопья относит вбок
export const SWAY = 12

// Случайные числа от 0 до 1, каждый раз одни и те же: рисунок не меняется от запуска к запуску
function dice(seed: number) {
  let value = seed
  return () => (value = (value * 16807) % 2147483647) / 2147483647
}

// Где на плитке лежат хлопья: вразброс, но не кучей
export function flakes({ size, count, from, to, seed }: SnowLayer): { x: number; y: number; r: number }[] {
  const next = dice(seed)
  const apart = (size / Math.sqrt(count)) * 0.62
  // Расстояние через край плитки: за ним такая же
  const gap = (a: number, b: number) => Math.min(Math.abs(a - b), size - Math.abs(a - b))
  const placed: { x: number; y: number; r: number }[] = []
  while (placed.length < count) {
    let [x, y] = [0, 0]
    for (let tries = 0; tries < 30; tries++) {
      ;[x, y] = [next() * size, next() * size]
      if (placed.every((one) => Math.hypot(gap(one.x, x), gap(one.y, y)) > apart)) break
    }
    placed.push({ x: at(x), y: at(y), r: at(from + next() * (to - from)) })
  }
  return placed
}

export function snowTile(layer: SnowLayer): string {
  const { size, opacity } = layer
  // Хлопья у края повторяются с другой стороны
  const around = (value: number, r: number) => (value < r ? [value, value + size] : value > size - r ? [value, value - size] : [value])
  const drawn = flakes(layer).flatMap(({ x, y, r }) => around(x, r).flatMap((cx) => around(y, r).map((cy) => `<circle cx="${at(cx)}" cy="${at(cy)}" r="${r}"/>`)))
  return svg(size, size, `<g fill="#ffffff" fill-opacity="${opacity}">${drawn.join('')}</g>`)
}

// ------------------------------------------------------------------ сугроб

export const DRIFT: [width: number, height: number] = [900, 96]
// Обе волны начинаются и кончаются на одной высоте и без наклона: стыка плиток не видно
const FAR = 'M0 44C90 44 120 12 230 12C350 12 400 52 520 52C640 52 660 20 760 20C830 20 850 44 900 44'
const NEAR = 'M0 60C80 60 150 44 260 44C390 44 420 78 540 78C660 78 700 50 790 50C840 50 860 60 900 60'

export function driftTile([far, near, light]: [string, string, string]): string {
  const [width, height] = DRIFT
  const wave = (line: string, color: string) => `<path d="${line}V${height + 1}H0Z" fill="${color}"/>`
  return svg(width, height, wave(FAR, far) + wave(NEAR, near) + `<path d="${NEAR}" fill="none" stroke="${light}" stroke-width="2.5"/>`, ` viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"`)
}

// ------------------------------------------------------------------ гирлянда

// Плитка: два провиса провода и шесть лампочек
export const GARLAND: [width: number, height: number] = [252, 40]
// Свет лампочек выходит за гирлянду вниз
export const GLOW_HEIGHT = 54
// Лампочки разгораются по очереди: очередей три, круг — столько секунд
export const TURNS = [0, 1, 2]
export const GLOW_ROUND = 4.8
const SAG = 13
const HALF = GARLAND[0] / 2
// На какой высоте провод в точке x
const wireAt = (x: number) => 1 + SAG * (1 - ((2 * (x % HALF)) / HALF - 1) ** 2)
const bulbAt = (i: number) => (GARLAND[0] / 6) * (i + 0.5)

export function garlandTile(wire: string, bulbs: string[]): string {
  const [width, height] = GARLAND
  const low = 1 + SAG * 2
  const string = `<path d="M0 1Q${HALF / 2} ${low} ${HALF} 1Q${HALF * 1.5} ${low} ${width} 1" fill="none" stroke="${wire}" stroke-width="1.8"/>`
  const drawn = bulbs.map((color, i) => {
    const x = bulbAt(i)
    // Лампочка висит вдоль провода, но не совсем: иначе у краёв она лежала бы на боку
    const lean = Math.atan((wireAt(x + 1) - wireAt(x - 1)) / 2) * (180 / Math.PI) * 0.6
    return (
      `<g transform="translate(${x} ${at(wireAt(x))}) rotate(${at(lean)})"><rect x="-3.2" y="-1.5" width="6.4" height="6" rx="1.6" fill="${wire}"/>` +
      `<path d="M0 3C5 3 6.5 8 5.5 12C4.6 15.5 2.4 18 0 19C-2.4 18 -4.6 15.5 -5.5 12C-6.5 8 -5 3 0 3Z" fill="${color}"/>` +
      `<path d="M-2.6 7C-3.2 9 -3 11 -2.2 13" fill="none" stroke="#ffffff" stroke-opacity="0.75" stroke-width="1.5" stroke-linecap="round"/></g>`
    )
  })
  return svg(width, height, string + drawn.join(''))
}

// Свет: ярче всего у середины, к краю сходит на нет
const halo = (id: string, color: string, stops: [at: number, opacity: number][]) =>
  `<radialGradient id="${id}">${stops.map(([offset, opacity]) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${at(opacity)}"/>`).join('')}</radialGradient>`

// Свет лампочек одной очереди
export function glowTile(turn: number, strength: number, bulbs: string[]): string {
  const lit = bulbs.map((color, i) => ({ color, x: bulbAt(i) })).filter((_, i) => i % TURNS.length === turn)
  const lights = lit.map(({ color }, i) => halo('light' + i, color, [[0, strength], [0.35, strength * 0.45], [1, 0]]))
  return svg(GARLAND[0], GLOW_HEIGHT, `<defs>${lights.join('')}</defs>` + lit.map(({ x }, i) => `<circle cx="${x}" cy="${at(wireAt(x) + 11)}" r="23" fill="url(#light${i})"/>`).join(''))
}

// ------------------------------------------------------------------ салют

// Ракета: полоска света, голова яркая, хвост гаснет
export const ROCKET: [width: number, height: number] = [3, 30]

export const rocketPicture = () =>
  svg(
    ...ROCKET,
    '<defs><linearGradient id="trail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9b0"/><stop offset="1" stop-color="#ffbe5a" stop-opacity="0"/></linearGradient></defs><rect width="3" height="30" rx="1.5" fill="url(#trail)"/>'
  )

const BURST = 300
// Из каких двух лампочек гирлянды берёт цвета каждая из четырёх вспышек
const PAIRS = [[0, 1], [1, 4], [3, 2], [4, 5]]
export const BURSTS = PAIRS.length

// Вспышка: лучи с искрой на конце, внутри второе кольцо другого цвета. Каждое кольцо — три пути, а не сотня элементов
export function burstPicture(kind: number, bulbs: string[]): string {
  const [main, second] = PAIRS[kind].map((i) => bulbs[i])
  const next = dice(11 + kind * 7)
  const ring = (count: number, near: number, far: number, color: string, width: number, spark: number) => {
    const [faint, bright, sparks]: string[][] = [[], [], []]
    for (let i = 0; i < count; i++) {
      const angle = ((2 * Math.PI) / count) * (i + (next() - 0.5) * 0.5)
      const end = near + (far - near) * next()
      const point = (part: number) => at(Math.sin(angle) * end * part) + ' ' + at(-Math.cos(angle) * end * part)
      faint.push(`M${point(0.42)}L${point(0.74)}`)
      bright.push(`M${point(0.74)}L${point(1)}`)
      sparks.push(`M${point(1)}h.1`)
    }
    const lines = (d: string[], stroke: number, opacity: number) => `<path d="${d.join('')}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${stroke}" stroke-linecap="round"/>`
    return lines(faint, width, 0.38) + lines(bright, width, 0.88) + lines(sparks, spark * 2, 1)
  }
  const side = BURST / 2
  return svg(
    BURST,
    BURST,
    `<defs>${halo('flash', main, [[0, 0.42], [0.55, 0.1], [1, 0]])}</defs><circle r="${side}" fill="url(#flash)"/>${ring(26, 118, 144, main, 2.2, 3.2)}${ring(16, 62, 88, second, 2, 2.7)}`,
    ` viewBox="${-side} ${-side} ${BURST} ${BURST}"`
  )
}
