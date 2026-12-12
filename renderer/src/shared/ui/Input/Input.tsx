import { type ComponentProps } from 'react'
import { cx } from '../lib/cx'
import s from './Input.module.css'

interface Look {
  // outlined — обычное поле с рамкой; plain — без рамки и фона, когда оформление даёт родитель
  variant?: 'outlined' | 'plain'
  // Во всю ширину родителя
  block?: boolean
}

export type InputProps = ComponentProps<'input'> & Look
export type TextAreaProps = ComponentProps<'textarea'> & Look
export type SelectProps = ComponentProps<'select'> & Look

// Поле ввода в одну строку
export function Input({ variant = 'outlined', block = false, className, ...rest }: InputProps) {
  return <input className={cx(s.root, s[variant], block && s.block, className)} {...rest} />
}

// Поле ввода в несколько строк. Растягивается на ширину родителя, размер мышью не меняется
export function TextArea({ variant = 'outlined', block = true, className, ...rest }: TextAreaProps) {
  return <textarea className={cx(s.root, s.area, s[variant], block && s.block, className)} {...rest} />
}

// Выбор одного значения из короткого списка. Варианты — обычные <option>
export function Select({ variant = 'outlined', block = false, className, ...rest }: SelectProps) {
  return <select className={cx(s.root, s.select, s[variant], block && s.block, className)} {...rest} />
}
