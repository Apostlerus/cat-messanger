import { type ComponentProps, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { Text } from '../Text/Text'
import s from './Button.module.css'

export interface ButtonProps extends ComponentProps<'button'> {
  // primary — главное действие; soft — второстепенное; plain — третье, одна надпись без заливки;
  // danger — опасное; dangerOutline — опасное, но ещё не подтверждённое
  variant?: 'primary' | 'soft' | 'plain' | 'danger' | 'dangerOutline'
  size?: 's' | 'm' | 'l'
  // Во всю ширину родителя
  block?: boolean
}

// Кнопка с подписью; перед подписью может стоять значок. Опасная часто встаёт на место той, которой её вызвали:
// второй щелчок двойного щелчка её не нажимает, иначе вопрос «точно?» ничего бы не спросил
export function Button({ variant = 'primary', size = 'm', block = false, type = 'button', className, onClick, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(s.root, s[variant], s[size], block && s.block, className)}
      onClick={(evt) => (variant === 'danger' && evt.detail > 1 ? undefined : onClick?.(evt))}
      {...rest}
    />
  )
}

interface ChoiceProps extends Omit<ButtonProps, 'size' | 'block'> {
  // Пояснение под кнопкой: когда выбирать этот вариант
  hint: ReactNode
}

// Вариант выбора: большая кнопка во всю ширину и пояснение под ней
export function Choice({ hint, ...button }: ChoiceProps) {
  return (
    <div className={s.choice}>
      <Button size="l" block {...button} />
      <Text tone="muted">{hint}</Text>
    </div>
  )
}
