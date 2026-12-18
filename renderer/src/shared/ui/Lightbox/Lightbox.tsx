import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './Lightbox.module.css'

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'onClick'> {
  src: string
  alt: string
  // Кнопки вверху справа
  actions?: ReactNode
  // Поверх картинки открыто меню (его передают детьми): нажатие мимо и Esc закрывают его, а не картинку
  held?: boolean
  onClose: () => void
}

// Картинка во всё окно. Закрывается нажатием в любом месте, кроме кнопок, и клавишей Esc
export function Lightbox({ src, alt, actions, held = false, onClose, className, children, ...rest }: Props) {
  // Меню закрывается уже по нажатию, а щелчок приходит после: помним, было ли оно открыто
  const spent = useRef(false)

  useEffect(() => {
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape' && !held) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, held])

  return (
    <div
      className={cx(s.root, className)}
      onMouseDown={() => {
        spent.current = held
      }}
      onClick={() => {
        if (!spent.current) onClose()
        spent.current = false
      }}
      {...rest}
    >
      <img src={src} alt={alt} />
      {actions !== undefined && (
        <div className={s.actions} onClick={(evt) => evt.stopPropagation()}>
          {actions}
        </div>
      )}
      {held && (
        <div className={s.over} onClick={(evt) => evt.stopPropagation()} onContextMenu={(evt) => evt.stopPropagation()}>
          {children}
        </div>
      )}
    </div>
  )
}
