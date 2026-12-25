import { GLOW_ROUND, SWAY, type SnowLayer } from '@/shared/newyear'

// Снег на телефоне идёт первые секунды после открытия чата, замедляется и повисает в воздухе: дальше экран стоит,
// и батарея не тратится. Всё движение — одно число от 0 до 1, и считает его сам Android, без страницы
export const FLIGHT_MS = 10000
// С этой доли пути снег замедляется
const SLOW = 0.6
// Столько секунд полного хода помещается в полёт вместе с замедлением
const SECONDS = (FLIGHT_MS / 1000) * (SLOW + (1 - SLOW) / 2)

// Ровный ход, потом плавная остановка
export const slowing = (t: number) => (t < SLOW ? t : t - (t - SLOW) ** 2 / (2 * (1 - SLOW))) / (SLOW + (1 - SLOW) / 2)

// На сколько точек слой опускается за полёт
export const fallOf = ({ size, fall }: SnowLayer) => (size / fall) * SECONDS

// Качание и мерцание — кривые, а Android умеет только отрезки: кривая набирается из них
const STEPS = 32
function curve(value: (seconds: number) => number) {
  const inputRange = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS)
  return { inputRange, outputRange: inputRange.map((part) => value(part * SECONDS)) }
}

export const swayOf = ({ sway }: SnowLayer) => curve((seconds) => -SWAY * Math.cos((Math.PI * seconds) / sway))

const smooth = (t: number) => t * t * (3 - 2 * t)

// Яркость ламп одной очереди: разгорелись, посветили, притихли. turn — на сколько третей круга очередь впереди первой
export const glowOf = (turn: number) =>
  curve((seconds) => {
    const at = (seconds / GLOW_ROUND + turn / 3) % 1
    return 0.2 + 0.8 * (at < 0.4 ? smooth(at / 0.4) : at < 0.6 ? 1 : smooth((1 - at) / 0.4))
  })
