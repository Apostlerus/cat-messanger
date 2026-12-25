import { LOOKS, patternPath, STROKE, TILE, useNewYear } from '@/shared/newyear'
import { type Backdrops } from '~/shared/ui'

let made: Backdrops | null = null

// Зимние фоны четырёх тем, а не в праздник — ничего: фон остаётся обычным
export function useBackdrops(): Backdrops | null {
  const { look } = useNewYear()
  if (!look) return null
  if (made === null) {
    const line = patternPath()
    const of = (name: keyof typeof LOOKS) => ({ ...LOOKS[name].sky, ink: LOOKS[name].ink, line, stroke: STROKE, tile: TILE })
    made = { light: of('light'), dark: of('dark'), manul: of('manul'), busya: of('busya') }
  }
  return made
}
