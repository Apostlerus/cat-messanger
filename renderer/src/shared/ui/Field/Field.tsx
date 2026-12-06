import { type ReactNode } from 'react'
import { Label, Text } from '../Text/Text'
import s from './Field.module.css'

interface Props {
  label: string
  // id поля, к которому относится подпись
  htmlFor?: string
  // Пояснение под полем
  hint?: ReactNode
  children: ReactNode
}

// Поле формы: подпись, само поле и пояснение под ним
export function Field({ label, htmlFor, hint, children }: Props) {
  return (
    <div className={s.root}>
      <Label htmlFor={htmlFor} className={s.label}>
        {label}
      </Label>
      {children}
      {hint !== undefined && (
        <Text tone="muted" className={s.hint}>
          {hint}
        </Text>
      )}
    </div>
  )
}
