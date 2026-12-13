import { type HTMLAttributes } from 'react'
import { cx } from '../lib/cx'
import s from './Meter.module.css'

interface Props extends HTMLAttributes<HTMLDivElement> {
  // Что измеряется: для тех, кто слушает окно, а не смотрит
  label: string
  // От 0 до 1
  value: number
}

// Полоска-шкала: сколько сейчас чего-то, что всё время меняется, например громкости
export function Meter({ label, value, className, ...rest }: Props) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className={cx(s.root, className)} {...rest}>
      <div className={s.fill} style={{ transform: `scaleX(${value})` }} />
    </div>
  )
}
