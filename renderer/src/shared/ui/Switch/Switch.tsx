import { type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Switch.module.css'

// Переключатель «включено — выключено». Только вид: нажатие ловит тот, кто его держит (пункт меню, подпись)
export function Switch({ checked }: { checked: boolean }) {
  return <span className={cx(s.root, checked && s.on)} />
}

interface SwitchItemProps {
  label: ReactNode
  // Вторая строка под подписью
  hint?: ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  'data-testid'?: string
}

// Строка с переключателем: подпись слева, переключатель справа, нажимается вся строка
export function SwitchItem({ label, hint, checked, onChange, ...rest }: SwitchItemProps) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={s.item} onClick={() => onChange(!checked)} {...rest}>
      <span className={s.itemText}>
        <span className={s.itemLabel}>{label}</span>
        {hint !== undefined && <span className={s.itemHint}>{hint}</span>}
      </span>
      <Switch checked={checked} />
    </button>
  )
}
