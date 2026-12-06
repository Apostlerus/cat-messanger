import { type HTMLAttributes } from 'react'
import { cx } from '../lib/cx'
import s from './Badge.module.css'

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'accent' | 'neutral' | 'warning'
}

// Короткая пометка рядом с названием: «это устройство», «отозвано»
export function Badge({ tone = 'accent', className, ...rest }: BadgeProps) {
  return <span className={cx(s.badge, s[tone], className)} {...rest} />
}

// Кружок с числом: непрочитанные сообщения. В выбранной строке списка цвета меняет сама строка
export function Counter({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.counter, className)} {...rest} />
}
