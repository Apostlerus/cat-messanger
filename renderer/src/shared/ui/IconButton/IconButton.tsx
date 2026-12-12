import { type ComponentProps } from 'react'
import { cx } from '../lib/cx'
import s from './IconButton.module.css'

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'title' | 'aria-label'> {
  // Что делает кнопка: подсказка при наведении и имя для чтения с экрана
  label: string
  // accent — кнопка в работе или главное действие; success — согласиться; danger — отказаться, прекратить
  tone?: 'neutral' | 'accent' | 'success' | 'danger'
  // С заливкой цветом оттенка; без неё кнопка прозрачна. У success и danger заливка есть всегда
  filled?: boolean
  size?: 's' | 'm' | 'l'
}

// Круглая кнопка со значком. Значок передаётся внутрь
export function IconButton({ label, tone = 'neutral', filled = false, size = 'm', type = 'button', className, ...rest }: IconButtonProps) {
  const fill = filled || tone === 'success' || tone === 'danger'
  return (
    <button
      type={type}
      title={label}
      aria-label={label}
      className={cx(s.root, s[tone], fill && s.filled, s[size], className)}
      {...rest}
    />
  )
}
