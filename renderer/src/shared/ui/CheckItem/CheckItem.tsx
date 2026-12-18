import { type ReactNode } from 'react'
import { CheckIcon } from '../icons'
import { cx } from '../lib/cx'
import s from './CheckItem.module.css'

interface Props {
  // Слева: кружок или значок
  leading?: ReactNode
  label: ReactNode
  // Вторая строка под подписью
  hint?: ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  'data-testid'?: string
  'data-chat-id'?: string
  'data-state'?: string
  'data-tab'?: string
}

// Строка с отметкой: из списка таких выбирают сразу несколько. Нажимается вся строка
export function CheckItem({ leading, label, hint, checked, onChange, ...rest }: Props) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} className={s.root} onClick={() => onChange(!checked)} {...rest}>
      {leading}
      <span className={s.text}>
        <span className={s.label}>{label}</span>
        {hint !== undefined && <span className={s.hint}>{hint}</span>}
      </span>
      <span className={cx(s.mark, checked && s.on)}>{checked && <CheckIcon size={16} />}</span>
    </button>
  )
}

interface LineProps {
  children: ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  'data-testid'?: string
  'data-item'?: string
}

// Дело из списка: отметка слева, текст в сколько угодно строк. Сделанное зачёркнуто и бледнее
export function CheckLine({ children, checked, onChange, ...rest }: LineProps) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} className={cx(s.line, checked && s.done)} onClick={() => onChange(!checked)} {...rest}>
      <span className={cx(s.mark, s.small, checked && s.on)}>{checked && <CheckIcon size={14} />}</span>
      <span className={s.words}>{children}</span>
    </button>
  )
}
