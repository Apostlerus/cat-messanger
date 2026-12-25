import { SvgXml } from 'react-native-svg'
import { PEEK_OVER, PEEK_SIZE, peekingManul, useNewYear } from '@/shared/newyear'

const WIDTH = 150
// Уже этого он на манула не похож
const LEAST = 58
const SHAPE = PEEK_SIZE[1] / PEEK_SIZE[0]

// Манул в новогодней шапке выглядывает из-за карточки под ним. free — сколько над карточкой места: с открытой
// клавиатурой его мало, и манул меньше. Не в праздник его нет
export function Peek({ free }: { free: number }) {
  const { look } = useNewYear()
  const width = Math.min(WIDTH, Math.floor(free / (SHAPE - PEEK_OVER)))
  if (!look || width < LEAST) return null
  return <SvgXml xml={picture()} width={width} height={width * SHAPE} style={{ marginBottom: -width * PEEK_OVER }} testID="new-year-manul" />
}

let ready: string | null = null
const picture = () => (ready ??= peekingManul())
