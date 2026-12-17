import { type ComponentProps, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './ListItem.module.css'

interface ListItemProps extends Omit<ComponentProps<'button'>, 'title' | 'children'> {
  selected?: boolean
  // Слева: кружок или значок
  leading?: ReactNode
  // Верхняя строка: название и, справа от него, короткая пометка (время)
  title: ReactNode
  aside?: ReactNode
  // Нижняя строка: пояснение и, справа от него, счётчик или значок
  subtitle?: ReactNode
  trailing?: ReactNode
  // Подсказка при наведении на строку
  hint?: string
  // В строке есть новое: название жирнее, пояснение и пометка не бледные
  fresh?: boolean
}

// Строка списка в две строки текста: слева кружок, справа название с временем и пояснение со счётчиком.
// Выбранная строка залита цветом; текст, пометки и счётчик внутри неё перекрашиваются сами
export function ListItem({ selected = false, leading, title, aside, subtitle, trailing, hint, fresh = false, type = 'button', className, ...rest }: ListItemProps) {
  return (
    <button type={type} title={hint} className={cx(s.root, selected && s.selected, fresh && s.fresh, className)} data-active={selected} {...rest}>
      {leading}
      <span className={s.text}>
        <span className={s.line}>
          <span className={s.title}>{title}</span>
          {aside !== undefined && <span className={s.aside}>{aside}</span>}
        </span>
        <span className={s.line}>
          <span className={s.subtitle}>{subtitle}</span>
          {trailing}
        </span>
      </span>
    </button>
  )
}

// Второстепенная приписка внутри названия строки
export function ListItemNote({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.note, className)} {...rest} />
}

// Найденное поиском место внутри пояснения строки
export function ListItemMark({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <mark className={cx(s.mark, className)} {...rest} />
}

// Значок справа во второй строке, когда счётчика нет: например, булавка у закреплённого чата
export function ListItemIcon({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.icon, className)} {...rest} />
}

// Заголовок раздела списка: «Чаты», «Сообщения»
export function ListHeading({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div role="heading" aria-level={2} className={cx(s.heading, className)} {...rest} />
}

// Выделенное слово внутри пояснения строки («Вы: »)
export function ListItemAccent({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.accent, className)} {...rest} />
}
