import { useEffect, type ComponentProps, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Drawer.module.css'

interface DrawerProps extends HTMLAttributes<HTMLDivElement> {
  // Имя панели для чтения с экрана
  label: string
  onClose: () => void
  children: ReactNode
}

// Панель, выезжающая слева поверх окна. Закрывается нажатием мимо неё и клавишей Esc.
// Остальные свойства (например, data-testid) уходят на подложку
export function Drawer({ label, onClose, children, className, ...rest }: DrawerProps) {
  useEffect(() => {
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className={cx(s.overlay, className)} onMouseDown={(evt) => evt.target === evt.currentTarget && onClose()} {...rest}>
      <aside className={s.panel} role="dialog" aria-label={label} data-testid="drawer-panel">
        {children}
      </aside>
    </div>
  )
}

interface MenuItemProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: ReactNode
  label: string
  // Что стоит справа от подписи: отметка, переключатель
  trailing?: ReactNode
  // danger — пункт, который что-то уничтожает: красный
  tone?: 'default' | 'danger'
}

// Пункт меню: значок, подпись и, если нужно, что-то справа
export function MenuItem({ icon, label, trailing, tone = 'default', type = 'button', className, ...rest }: MenuItemProps) {
  return (
    <button type={type} className={cx(s.item, tone === 'danger' && s.danger, className)} {...rest}>
      <span className={s.itemIcon}>{icon}</span>
      <span className={s.itemLabel}>{label}</span>
      {trailing}
    </button>
  )
}

// Точка-отметка у пункта меню: в этом разделе есть что-то, требующее внимания
export function MenuMark({ title }: { title: string }) {
  return <span className={s.mark} title={title} />
}
