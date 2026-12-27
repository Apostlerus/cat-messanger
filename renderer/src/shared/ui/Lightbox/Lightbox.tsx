import { useRef, type HTMLAttributes, type ReactNode, type SyntheticEvent } from 'react'
import { cx } from '../lib/cx'
import { useLayer } from '../lib/layers'
import { useZoom } from './useZoom'
import s from './Lightbox.module.css'

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'onClick'> {
  src: string
  alt: string
  // Кнопки вверху справа
  actions?: ReactNode
  // Поверх картинки открыто меню (его передают детьми): нажатие мимо закрывает его, а не картинку
  held?: boolean
  onClose: () => void
}

const stop = (evt: SyntheticEvent) => evt.stopPropagation()

// Картинка во всё окно. Колёсико увеличивает место под указателем, увеличенную картинку двигают мышью (useZoom).
// Нажатие в любом месте, кроме кнопок, закрывает её, а увеличенную сначала возвращает целиком; Esc закрывает сразу
export function Lightbox({ src, alt, actions, held = false, onClose, className, children, ...rest }: Props) {
  // Меню закрывается уже по нажатию, а щелчок приходит после: помним, было ли оно открыто
  const spent = useRef(false)

  const box = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLImageElement>(null)
  const { enlarged, moving, style, onKey, onPress, hold } = useZoom(box, picture, held)
  useLayer(box, onClose, onKey)

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      tabIndex={-1}
      className={cx(s.root, enlarged && s.enlarged, moving && s.moving, className)}
      onMouseDown={() => {
        spent.current = held
      }}
      onClick={() => {
        if (!spent.current && !onPress()) onClose()
        spent.current = false
      }}
      {...hold}
      {...rest}
    >
      <img ref={picture} src={src} alt={alt} style={style} />
      {actions !== undefined && (
        <div className={s.actions} onClick={stop} onPointerDown={stop}>
          {actions}
        </div>
      )}
      {held && (
        <div className={s.over} onClick={stop} onPointerDown={stop} onContextMenu={stop}>
          {children}
        </div>
      )}
    </div>
  )
}
