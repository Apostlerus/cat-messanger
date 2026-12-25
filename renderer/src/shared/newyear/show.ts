// Салют в полночь, когда наступает новый год. На каждом устройстве он один раз в году. Kot в полночь был закрыт или
// спрятан — салют ждёт, пока на него взглянут, но не дольше часа
import { HOUR, recall, remember } from './store'

// Год последнего показанного салюта
const KEY = 'kot.newyear.show'

export interface Shot {
  // Где вспышка: доли места, в процентах, и её размер в точках
  x: number
  y: number
  size: number
  // Когда взлетает и когда вспыхивает, миллисекунды от начала салюта
  rise: number
  burst: number
}

export const RISE_MS = 660
export const BURST_MS = 2200
// Ракеты взлетают одна за другой, вспышка — когда ракета почти долетела
const GAP = 620
const PLACES = [
  [22, 32, 260],
  [70, 24, 330],
  [46, 44, 230],
  [86, 46, 240],
  [12, 52, 220],
  [58, 22, 300],
  [32, 26, 280],
  [79, 31, 330],
  [19, 38, 240],
  [63, 46, 260],
  [41, 24, 340],
  [87, 26, 260],
  [13, 27, 300],
  [54, 34, 390]
]
export const SHOTS: Shot[] = PLACES.map(([x, y, size], i) => ({ x, y, size, rise: i * GAP, burst: i * GAP + GAP }))
export const SHOW_MS = PLACES.length * GAP + BURST_MS

let started: number | null = null

// Сколько миллисекунд салют уже идёт; null — не идёт. Человек перешёл в другой чат — там он продолжается с того же места
export function showTime(): number | null {
  if (started === null) return null
  const passed = Date.now() - started
  return passed >= 0 && passed < SHOW_MS ? passed : null
}

// Начать салют, если для него самое время. true — начался
export function startShow(): boolean {
  const now = new Date()
  const year = String(now.getFullYear())
  if (now.getMonth() !== 0 || now.getDate() !== 1 || now.getHours() !== 0) return false
  // Второе условие — на случай, когда запомнить негде
  if (recall(KEY) === year || (started !== null && Date.now() - started < HOUR)) return false
  remember(KEY, year)
  started = Date.now()
  return true
}
