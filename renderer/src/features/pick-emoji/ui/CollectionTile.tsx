import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { loadOwn, type CollectionKind, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { CloseIcon, cx } from '@/shared/ui'
import { LOOKS } from '../config/collections'
import s from './CollectionTile.module.css'

// Нажатие мышью не забирает фокус у поля ввода
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

interface Props {
  kind: CollectionKind
  one: OwnPicture
  // Отмечена среди остальных
  selected?: boolean
  // Отправить; нет — на неё можно только посмотреть
  onPick?: () => void
  // Убрать из своих; нет — крестика нет
  onRemove?: () => void
}

// Одна своя гифка или стикер. Картинка читается, только когда плитку видно: их бывает до двухсот, и все сразу заняли бы
// много памяти
export function CollectionTile({ kind, one, selected = false, onPick, onRemove }: Props) {
  const look = LOOKS[kind]
  const box = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const el = box.current
    if (el === null) return
    let alive = true
    const seen = new IntersectionObserver((list) => {
      if (!list.some((entry) => entry.isIntersecting)) return
      seen.disconnect()
      loadOwn(one).then(
        (next) => alive && setUrl(next),
        () => {}
      )
    })
    seen.observe(el)
    return () => {
      alive = false
      seen.disconnect()
    }
  }, [one])
  return (
    <div ref={box} className={cx(s.tile, s[kind], selected && s.selected)}>
      <button
        type="button"
        className={s.send}
        title={onPick === undefined ? undefined : t('Отправить')}
        aria-label={look.send}
        disabled={onPick === undefined}
        data-testid={look.mark('item')}
        data-own={one.id}
        data-selected={selected ? 'yes' : undefined}
        data-ready={url !== null ? 'yes' : undefined}
        onMouseDown={keepFocus}
        onClick={onPick}
      >
        {url !== null && <img className={s.picture} src={url} alt="" draggable={false} />}
      </button>
      {onRemove !== undefined && (
        <button type="button" className={s.remove} title={look.remove} aria-label={look.remove} data-testid={look.mark('remove')} onMouseDown={keepFocus} onClick={onRemove}>
          <CloseIcon size={16} />
        </button>
      )}
    </div>
  )
}
