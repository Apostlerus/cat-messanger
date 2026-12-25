import { PEEK_OVER, PEEK_SIZE, peekingManul, svgAddress, useNewYear } from '@/shared/newyear'
import s from './Peek.module.css'

// Манул в новогодней шапке выглядывает из-за карточки, которая стоит под ним. В остальные дни его нет
export function Peek() {
  const { look } = useNewYear()
  if (!look) return null
  return <img className={s.manul} style={{ aspectRatio: PEEK_SIZE.join(' / '), marginBottom: `calc(var(--width) * -${PEEK_OVER})` }} src={picture()} alt="" draggable={false} data-testid="new-year-manul" />
}

let ready: string | null = null
const picture = () => (ready ??= svgAddress(peekingManul()))
