import { type ComponentProps, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Sections.module.css'

interface SectionsProps {
  // Список разделов слева: SectionTab
  nav: ReactNode
  children: ReactNode
  // Имя списка для чтения с экрана
  label: string
}

// Окно из разделов: слева их список, справа открытый раздел. Открытый раздел прокручивается сам, список стоит
export function Sections({ nav, children, label }: SectionsProps) {
  return (
    <div className={s.root}>
      <nav className={s.nav} aria-label={label} role="tablist" aria-orientation="vertical">
        {nav}
      </nav>
      <div className={s.body} role="tabpanel">
        {children}
      </div>
    </div>
  )
}

interface SectionTabProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: ReactNode
  label: string
  selected: boolean
  // Что стоит справа: отметка «требует внимания»
  trailing?: ReactNode
}

export function SectionTab({ icon, label, selected, trailing, type = 'button', className, ...rest }: SectionTabProps) {
  return (
    <button type={type} role="tab" aria-selected={selected} className={cx(s.tab, selected && s.selected, className)} {...rest}>
      <span className={s.icon}>{icon}</span>
      <span className={s.label}>{label}</span>
      {trailing}
    </button>
  )
}

// Заголовок части внутри раздела
export function SectionHeading({ className, ...rest }: ComponentProps<'h3'>) {
  return <h3 className={cx(s.heading, className)} {...rest} />
}
