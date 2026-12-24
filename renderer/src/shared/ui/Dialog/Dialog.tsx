import { useRef, type HTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { t } from '@/shared/lang'
import { CloseIcon } from '../icons'
import { IconButton } from '../IconButton/IconButton'
import { cx } from '../lib/cx'
import { useLayer } from '../lib/layers'
import s from './Dialog.module.css'

interface DialogProps {
  title: string
  onClose: () => void
  children: ReactNode
  // s — короткий вопрос; l — шире и для длинных списков; xl — окно из разделов (настройки); xxl — почти во всё окно (рисование)
  size?: 's' | 'm' | 'l' | 'xl' | 'xxl'
  closeLabel?: string
}

// Окно поверх приложения. Закрывается крестиком, нажатием мимо него и клавишей Esc.
// Окно можно открыть поверх другого окна: Esc закрывает только верхнее, а Tab из него не уводит (lib/layers.ts)
export function Dialog({ title, onClose, children, size = 'm', closeLabel = t('Закрыть') }: DialogProps) {
  const box = useRef<HTMLDivElement>(null)
  useLayer(box, onClose)
  // Окно открыли двойным щелчком: второй щелчок приходится уже мимо окна и закрыл бы его сразу
  const outside = (evt: MouseEvent) => evt.target === evt.currentTarget && evt.detail < 2 && onClose()

  return (
    // data-layer — чтобы панель, над которой открыто окно, не считала нажатие в нём нажатием мимо себя
    <div className={s.overlay} data-layer="dialog" onMouseDown={outside}>
      <div ref={box} className={cx(s.panel, s[size])} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} data-testid="dialog">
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
