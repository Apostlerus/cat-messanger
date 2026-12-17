import { type ComponentProps, type CSSProperties } from 'react'
import { cx } from '../lib/cx'
import s from './ColorSwatch.module.css'

// Цвет, которым рисует сам образец: его нельзя взять из темы, это то, что выбирают
const dot = (color: string) => ({ '--swatch': color }) as CSSProperties

interface SwatchProps extends Omit<ComponentProps<'button'>, 'children' | 'color'> {
  // Цвет в виде #rrggbb
  color: string
  // Как цвет называется: подсказка и имя для чтения с экрана
  label: string
  selected: boolean
}

// Кружок цвета, из которого выбирают: цвет кисти, цвет листа
export function ColorSwatch({ color, label, selected, className, type = 'button', ...rest }: SwatchProps) {
  return (
    <button type={type} role="radio" aria-checked={selected} aria-label={label} title={label} className={cx(s.root, selected && s.selected, className)} {...rest}>
      <span className={s.dot} style={dot(color)} />
    </button>
  )
}

interface PickProps extends Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange' | 'color'> {
  color: string
  label: string
  selected: boolean
  onPick: (color: string) => void
}

// Свой цвет: кружок в радужной рамке, по нажатию — выбор цвета системы
export function ColorPick({ color, label, selected, onPick, className, ...rest }: PickProps) {
  return (
    <label className={cx(s.root, s.pick, selected && s.selected, className)} title={label}>
      <span className={s.dot} style={dot(color)} />
      <input type="color" className={s.input} aria-label={label} value={color} onChange={(evt) => onPick(evt.target.value)} {...rest} />
    </label>
  )
}
