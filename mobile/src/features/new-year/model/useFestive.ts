import { LOOKS, patternPath, STROKE, TILE, useNewYear } from '@/shared/newyear'
import { type Festive } from '~/shared/ui'

let made: Festive | null = null

// '#ffffff' и 0.5 -> 'rgba(255, 255, 255, 0.5)'
const tint = ({ color, opacity }: { color: string; opacity: number }) => `rgba(${[1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)).join(', ')}, ${opacity})`

// Зимние фоны четырёх тем, а не в праздник — ничего: фон остаётся обычным
export function useFestive(): Festive | null {
  const { look } = useNewYear()
  if (!look) return null
  if (made === null) {
    const d = patternPath()
    const of = (name: keyof typeof LOOKS) => ({ sheen: LOOKS[name].sky, drawing: { d, tile: TILE, color: tint(LOOKS[name].ink), line: STROKE } })
    made = { light: of('light'), dark: of('dark'), manul: of('manul'), busya: of('busya') }
  }
  return made
}
