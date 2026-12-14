import { type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { hue } from '../lib/hue'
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
  // Слева от пузыря, у нижнего края: кружок автора. null — место под него пустует; не задано — места нет
  leading?: ReactNode
  children: ReactNode
}

// Пузырь сообщения. Остальные свойства (data-testid и другие признаки) уходят на строку, в которой он стоит
export function Bubble({ side, tail = false, marked = false, plain = false, leading, className, children, ...rest }: BubbleProps) {
  return (
    <div className={cx(s.row, s[side], tail && s.tail, marked && s.marked, plain && s.plain, className)} {...rest}>
      {leading !== undefined && <div className={s.leading}>{leading}</div>}
      <div className={s.bubble}>{children}</div>
    </div>
  )
}

interface BubbleAuthorProps extends HTMLAttributes<HTMLDivElement> {
  // От чего зависит цвет: тот же, что у кружка этого человека (Avatar)
  seed: string | null
  // Пузыря нет, подпись стоит на фоне чата: ей нужна своя подложка
  overlay?: boolean
}

// Кто написал: первая строка пузыря
export function BubbleAuthor({ seed, overlay = false, className, style, ...rest }: BubbleAuthorProps) {
  const color = overlay ? undefined : `hsl(${hue(seed)} var(--color-author))`
  return <div className={cx(s.author, overlay && s.authorOverlay, className)} style={{ color, ...style }} {...rest} />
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
