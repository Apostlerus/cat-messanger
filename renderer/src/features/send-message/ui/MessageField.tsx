import { cx, TextArea, type TextAreaProps } from '@/shared/ui'
import s from './MessageField.module.css'

interface Props extends Omit<TextAreaProps, 'value' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  // Нажат Enter без Shift
  onSubmit: () => void
}

// Поле, в котором набирают сообщение. Enter отправляет, Shift+Enter переносит строку.
// Остальные свойства (ref, onPaste, onKeyDown, placeholder) уходят на само поле
export function MessageField({ value, onChange, onSubmit, onKeyDown, className, ...rest }: Props) {
  return (
    <TextArea
      variant="plain"
      block={false}
      rows={1}
      data-testid="composer-input"
      className={cx(s.root, className)}
      value={value}
      onChange={(evt) => onChange(evt.target.value)}
      onKeyDown={(evt) => {
        if (onKeyDown !== undefined) onKeyDown(evt)
        if (evt.key === 'Enter' && !evt.shiftKey) {
          evt.preventDefault()
          onSubmit()
        }
      }}
      {...rest}
    />
  )
}
