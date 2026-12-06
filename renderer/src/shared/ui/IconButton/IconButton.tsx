import { type ComponentProps } from 'react'
import { cx } from '../lib/cx'
import s from './IconButton.module.css'

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'title' | 'aria-label'> {
  // Что делает кнопка: подсказка при наведении и имя для чтения с экрана
  label: string
  // accent — кнопка в работе или главное действие
  tone?: 'neutral' | 'accent'
  size?: 's' | 'm'
}

// Круглая кнопка со значком. Значок передаётся внутрь
export function IconButton({ label, tone = 'neutral', size = 'm', type = 'button', className, ...rest }: IconButtonProps) {
  return <button type={type} title={label} aria-label={label} className={cx(s.root, s[tone], s[size], className)} {...rest} />
}
