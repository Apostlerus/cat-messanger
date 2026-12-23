import { type HTMLAttributes, type ReactNode } from 'react'
import { t } from '@/shared/lang'
import { CloseIcon } from '../icons'
import { IconButton } from '../IconButton/IconButton'
import { cx } from '../lib/cx'
import { useEscape } from '../lib/layers'
import s from './Dialog.module.css'

interface DialogProps {
  title: string
  onClose: () => void
  children: ReactNode
  // l — шире и для длинных списков; xl — окно из разделов (настройки); xxl — почти во всё окно (рисование)
  size?: 'm' | 'l' | 'xl' | 'xxl'
  closeLabel?: string
}

// Окно поверх приложения. Закрывается крестиком, нажатием мимо него и клавишей Esc.
// Окно можно открыть поверх другого окна: Esc закрывает только верхнее
export function Dialog({ title, onClose, children, size = 'm', closeLabel = t('Закрыть') }: DialogProps) {
  useEscape(onClose)

  return (
    // data-layer — чтобы панель, над которой открыто окно, не считала нажатие в нём нажатием мимо себя
    <div className={s.overlay} data-layer="dialog" onMouseDown={(evt) => evt.target === evt.currentTarget && onClose()}>
      <div className={cx(s.panel, s[size])} role="dialog" aria-label={title} data-testid="dialog">
        <div className={s.head}>
          <h2>{title}</h2>
          <IconButton label={closeLabel} data-testid="dialog-close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}

// Кнопки внизу диалога: справа, главная последней
export function DialogActions({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.actions, className)} {...rest} />
}
