import { type ComponentProps, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react'
import { CheckIcon, DoubleCheckIcon } from '../icons'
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
  // Рядом с пузырём, со стороны середины ленты: видно, пока на строку наведена мышь или в ней фокус
  action?: ReactNode
  // Подсветить пузырь на мгновение: к нему только что перешли
  flash?: boolean
  // Под пузырём: реакции (BubbleReactions). Так они стоят и под стикером, у которого пузыря нет
  footer?: ReactNode
  children: ReactNode
}

// Пузырь сообщения. Остальные свойства (data-testid и другие признаки) уходят на строку, в которой он стоит
export function Bubble({ side, tail = false, marked = false, plain = false, leading, action, flash = false, footer, className, children, ...rest }: BubbleProps) {
  return (
    <div className={cx(s.row, s[side], tail && s.tail, marked && s.marked, plain && s.plain, flash && s.flash, className)} {...rest}>
      {leading !== undefined && <div className={s.leading}>{leading}</div>}
      {action !== undefined && side === 'out' && <div className={s.action}>{action}</div>}
      <div className={s.column}>
        <div className={s.bubble}>{children}</div>
        {footer}
      </div>
      {action !== undefined && side === 'in' && <div className={s.action}>{action}</div>}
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

interface BubbleTicksProps extends HTMLAttributes<HTMLSpanElement> {
  // sent — ещё не дошло (✓), fixed — дошло (✓✓), read — прочитано (✓✓ другого цвета)
  state: 'sent' | 'fixed' | 'read'
}

// Отметка доставки у своего сообщения: стоит в BubbleMeta после времени. Что она значит, говорит title
export function BubbleTicks({ state, className, ...rest }: BubbleTicksProps) {
  return (
    <span className={cx(s.ticks, state === 'read' && s.ticksRead, className)} {...rest}>
      {state === 'sent' ? <CheckIcon /> : <DoubleCheckIcon />}
    </span>
  )
}

interface QuoteProps extends Omit<ComponentProps<'button'>, 'title'> {
  // От чего зависит цвет полосы и имени: тот же, что у кружка этого человека
  seed: string | null
  // Чьё сообщение или что с ним делают: «Алиса», «Изменение сообщения»
  title: ReactNode
  // Начало его текста, в одну строку
  text: ReactNode
}

// Цитата: на какое сообщение ответ. Стоит в пузыре над текстом и над полем ввода; нажатие ведёт к сообщению
export function Quote({ seed, title, text, className, style, type = 'button', ...rest }: QuoteProps) {
  const color = { '--quote-color': `hsl(${hue(seed)} var(--color-author))`, ...style } as CSSProperties
  return (
    <button type={type} className={cx(s.quote, className)} style={color} {...rest}>
      <span className={s.quoteTitle}>{title}</span>
      <span className={s.quoteText}>{text}</span>
    </button>
  )
}

// Реакции под пузырём, в строку с переносом
export function BubbleReactions({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.reactions, className)} {...rest} />
}

interface ReactionProps extends Omit<ComponentProps<'button'>, 'children'> {
  // Рисунок реакции
  src: string
  // Сколько человек так ответили
  count: number
  // Среди них и сам человек
  active?: boolean
}

// Одна реакция: рисунок и число. Остальные свойства (title, aria-label, data-*) уходят на кнопку
export function Reaction({ src, count, active = false, className, type = 'button', ...rest }: ReactionProps) {
  return (
    <button type={type} className={cx(s.reaction, active && s.reactionActive, className)} aria-pressed={active} {...rest}>
      <img className={s.reactionImage} src={src} alt="" draggable={false} />
      <span>{count}</span>
    </button>
  )
}
