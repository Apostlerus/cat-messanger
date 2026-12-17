import { type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Disclosure.module.css'

interface DisclosureProps extends Omit<HTMLAttributes<HTMLDetailsElement>, 'title'> {
  // Строка, по которой раскрывают; остальное видно, только когда раскрыто
  title: ReactNode
}

// Раскрывающийся блок: заголовок со стрелкой, под ним то, что не нужно видеть всё время
export function Disclosure({ title, className, children, ...rest }: DisclosureProps) {
  return (
    <details className={cx(s.root, className)} {...rest}>
      <summary className={s.title}>{title}</summary>
      <div className={s.body}>{children}</div>
    </details>
  )
}
