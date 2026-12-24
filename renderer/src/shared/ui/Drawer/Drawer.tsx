import { useContext, useRef, type ComponentProps, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { step, useLayer } from '../lib/layers'
import { InMenu } from '../Menu/inMenu'
import s from './Drawer.module.css'

interface DrawerProps extends HTMLAttributes<HTMLDivElement> {
  // Имя панели для чтения с экрана
  label: string
  onClose: () => void
  children: ReactNode
}

// Стрелки ходят по панели так же, как Tab: она и есть меню
function arrows(evt: KeyboardEvent, box: HTMLElement): boolean {
  if (evt.key !== 'ArrowDown' && evt.key !== 'ArrowUp') return false
  step(box, evt.key === 'ArrowUp')
  return true
}

// Панель, выезжающая слева поверх окна. Закрывается нажатием мимо неё и клавишей Esc, Tab из неё не уводит.
// Остальные свойства (например, data-testid) уходят на подложку
export function Drawer({ label, onClose, children, className, ...rest }: DrawerProps) {
  const box = useRef<HTMLElement>(null)
  useLayer(box, onClose, arrows)

  return (
    <div className={cx(s.overlay, className)} onMouseDown={(evt) => evt.target === evt.currentTarget && onClose()} {...rest}>
      <aside ref={box} className={s.panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} data-testid="drawer-panel">
        {children}
      </aside>
    </div>
  )
}

interface MenuItemProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: ReactNode
  label: string
  // Пояснение под подписью, мелко
  hint?: string
  // Что стоит справа от подписи: отметка, переключатель
  trailing?: ReactNode
  // danger — пункт, который что-то уничтожает: красный
  tone?: 'default' | 'danger'
}

// Пункт меню: значок, подпись и, если нужно, что-то справа. В меню у места нажатия (ContextMenu) по пунктам ходят
// стрелками, а в панели слева это обычные кнопки. Меню встаёт прямо под мышью: второй щелчок двойного щелчка,
// которым его открыли, пункт не нажимает
export function MenuItem({ icon, label, hint, trailing, tone = 'default', type = 'button', className, onClick, ...rest }: MenuItemProps) {
  const menu = useContext(InMenu)
  return (
    <button
      type={type}
      role={menu ? 'menuitem' : undefined}
      tabIndex={menu ? -1 : undefined}
      className={cx(s.item, hint !== undefined && s.tall, tone === 'danger' && s.danger, className)}
      onClick={(evt) => (evt.detail > 1 ? undefined : onClick?.(evt))}
      {...rest}
    >
      <span className={s.itemIcon}>{icon}</span>
      <span className={s.itemLabel}>
        {label}
        {hint !== undefined && <span className={s.itemHint}>{hint}</span>}
      </span>
      {trailing}
    </button>
  )
}

// Точка-отметка у пункта меню: в этом разделе есть что-то, требующее внимания
export function MenuMark({ title }: { title: string }) {
  return <span className={s.mark} title={title} />
}
