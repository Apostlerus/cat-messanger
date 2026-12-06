import { type HTMLAttributes, type LabelHTMLAttributes } from 'react'
import { cx } from '../lib/cx'
import s from './Text.module.css'

export interface TextProps extends HTMLAttributes<HTMLElement> {
  as?: 'p' | 'span' | 'div' | 'li'
  // muted — второстепенный текст (он же мельче); danger — отказ; warning — предупреждение; accent — главный цвет
  tone?: 'default' | 'muted' | 'danger' | 'warning' | 'accent'
  // Размер шрифта. Не задан — как у окружающего текста (у muted — на шаг меньше)
  size?: 'xs' | 's' | 'm' | 'l' | 'xl'
  weight?: 'normal' | 'medium' | 'bold'
  // В одну строку: что не поместилось, заменяется многоточием. Элемент при этом становится блочным
  truncate?: boolean
}

// Текст с оттенком смысла. Обычный абзац без оттенка пишется просто тегом <p>
export function Text({ as: Tag = 'p', tone = 'default', size, weight, truncate = false, className, ...rest }: TextProps) {
  return (
    <Tag className={cx(s[tone], size && s['size-' + size], weight && s['weight-' + weight], truncate && s.truncate, className)} {...rest} />
  )
}

// Сообщение об отказе под формой или действием
export function ErrorText({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.error, className)} {...rest} />
}

// Подпись к полю или к значению. С htmlFor это <label>, привязанный к полю
export function Label({ htmlFor, className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
  if (htmlFor !== undefined) return <label htmlFor={htmlFor} className={cx(s.label, className)} {...rest} />
  return <span className={cx(s.label, className)} {...(rest as HTMLAttributes<HTMLSpanElement>)} />
}
