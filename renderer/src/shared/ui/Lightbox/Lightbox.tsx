import { useEffect, type HTMLAttributes } from 'react'
import { cx } from '../lib/cx'
import s from './Lightbox.module.css'

interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'onClick'> {
  src: string
  alt: string
  onClose: () => void
}

// Картинка во всё окно. Закрывается нажатием в любом месте и клавишей Esc
export function Lightbox({ src, alt, onClose, className, ...rest }: Props) {
  useEffect(() => {
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className={cx(s.root, className)} onClick={onClose} {...rest}>
      <img src={src} alt={alt} />
    </div>
  )
}
