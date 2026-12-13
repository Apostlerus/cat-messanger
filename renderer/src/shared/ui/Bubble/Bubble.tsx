import { type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Bubble.module.css'

interface BubbleProps extends HTMLAttributes<HTMLDivElement> {
  // in — чужое сообщение, слева; out — своё, справа
  side: 'in' | 'out'
  // Последнее в пачке сообщений одного человека: у него «хвостик» в сторону автора
  tail?: boolean
  // Полоса предупреждения слева: сообщение стоит не там, где его ждут
  marked?: boolean
  // Без самого пузыря: содержимое стоит прямо на фоне чата
  plain?: boolean
  children: ReactNode
}

// Пузырь сообщения. Остальные свойства (data-testid и другие признаки) уходят на строку, в которой он стоит
export function Bubble({ side, tail = false, marked = false, plain = false, className, children, ...rest }: BubbleProps) {
  return (
    <div className={cx(s.row, s[side], tail && s.tail, marked && s.marked, plain && s.plain, className)} {...rest}>
      <div className={s.bubble}>{children}</div>
    </div>
  )
}

interface BubbleTextProps extends HTMLAttributes<HTMLSpanElement> {
  // Очень крупно: сообщение из одних смайликов
  jumbo?: boolean
}

// Текст сообщения
export function BubbleText({ jumbo = false, className, ...rest }: BubbleTextProps) {
  return <span className={cx(jumbo && s.jumbo, className)} {...rest} />
}

interface BubbleMetaProps extends HTMLAttributes<HTMLSpanElement> {
  // Поверх содержимого, на тёмной подложке: у картинки без подписи
  overlay?: boolean
}

// Время и отметки доставки: в правом нижнем углу пузыря
export function BubbleMeta({ overlay = false, className, ...rest }: BubbleMetaProps) {
  return <span className={cx(s.meta, overlay && s.metaOverlay, className)} {...rest} />
}
