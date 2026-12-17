import { type ComponentProps, type KeyboardEvent } from 'react'
import { cx } from '../lib/cx'
import s from './Tabs.module.css'

interface TabsProps extends ComponentProps<'div'> {
  // Имя строки вкладок для чтения с экрана
  label: string
}

// Строка вкладок: одна выбрана, у выбранной черта снизу. Стрелки влево и вправо переходят к соседней вкладке
export function Tabs({ label, className, onKeyDown, ...rest }: TabsProps) {
  const move = (evt: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(evt)
    if (evt.defaultPrevented || (evt.key !== 'ArrowLeft' && evt.key !== 'ArrowRight')) return
    const tabs = [...evt.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')]
    const at = tabs.findIndex((tab) => tab === document.activeElement)
    if (at < 0 || tabs.length === 0) return
    evt.preventDefault()
    const next = tabs[(at + (evt.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
    next.focus()
    next.click()
  }
  return <div role="tablist" aria-label={label} className={cx(s.root, className)} onKeyDown={move} {...rest} />
}

interface TabProps extends Omit<ComponentProps<'button'>, 'children'> {
  label: string
  selected: boolean
  // Число рядом с подписью: например, в скольких чатах есть непрочитанное. 0 — не показывать
  count?: number
}

export function Tab({ label, selected, count = 0, type = 'button', className, ...rest }: TabProps) {
  return (
    <button type={type} role="tab" aria-selected={selected} tabIndex={selected ? 0 : -1} data-count={count} className={cx(s.tab, selected && s.selected, className)} {...rest}>
      <span className={s.label}>{label}</span>
      {count > 0 && <span className={s.count}>{count > 99 ? '99+' : count}</span>}
    </button>
  )
}
