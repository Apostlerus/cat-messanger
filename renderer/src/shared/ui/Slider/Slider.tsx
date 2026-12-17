import { type ComponentProps } from 'react'
import { cx } from '../lib/cx'
import s from './Slider.module.css'

interface Props extends Omit<ComponentProps<'input'>, 'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'> {
  // Что двигают: для тех, кто слушает окно, а не смотрит
  label: string
  // От 0 до 1
  value: number
  onChange: (value: number) => void
}

// Ползунок от нуля до полного: громкость. Заливка слева от бегунка показывает, сколько выбрано
export function Slider({ label, value, onChange, className, style, ...rest }: Props) {
  return (
    <input
      type="range"
      aria-label={label}
      min={0}
      max={100}
      step={1}
      value={Math.round(value * 100)}
      className={cx(s.root, className)}
      style={{ ...style, '--slider-fill': Math.round(value * 100) + '%' } as ComponentProps<'input'>['style']}
      onChange={(evt) => onChange(Number(evt.target.value) / 100)}
      {...rest}
    />
  )
}
