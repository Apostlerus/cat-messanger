import { useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { t } from '@/shared/lang'
import { Button, DialogActions, ErrorText, Notice, Slider, Text } from '@/shared/ui'
import { squareOf, type AvatarSource, type Square } from '../lib/avatar'
import s from './AvatarEditor.module.css'

// Сторона окошка, в точках экрана
const STAGE = 240
// Насколько можно приблизить: во столько раз меньше короткой стороны
const MAX_ZOOM = 5

interface Props {
  source: AvatarSource
  busy: boolean
  error: string | null
  onCancel: () => void
  onSave: (square: Square) => void
}

// Выбор квадрата для аватарки: картинку двигают мышью, приближают ползунком или колёсиком.
// Что видно в кружке, то и станет аватаркой
export function AvatarEditor({ source, busy, error, onCancel, onSave }: Props) {
  const [zoom, setZoom] = useState(1)
  const [center, setCenter] = useState({ x: source.width / 2, y: source.height / 2 })
  const drag = useRef<{ x: number; y: number } | null>(null)

  const square = squareOf(source, zoom, center)
  // Точек экрана на точку картинки
  const k = STAGE / square.side
  // Середина видимого квадрата: от неё двигают и приближают, чтобы край картинки не уходил внутрь кружка
  const middle = { x: square.x + square.side / 2, y: square.y + square.side / 2 }

  const move = (evt: PointerEvent<HTMLDivElement>) => {
    if (drag.current === null) return
    const dx = evt.clientX - drag.current.x
    const dy = evt.clientY - drag.current.y
    drag.current = { x: evt.clientX, y: evt.clientY }
    setCenter({ x: middle.x - dx / k, y: middle.y - dy / k })
  }
  const zoomTo = (next: number) => {
    setCenter(middle)
    setZoom(Math.min(MAX_ZOOM, Math.max(1, next)))
  }

  return (
    <div className={s.root} data-testid="avatar-editor">
      <div
        className={s.stage}
        style={{ width: STAGE, height: STAGE }}
        data-testid="avatar-stage"
        data-crop={square.x + ',' + square.y + ',' + square.side}
        onPointerDown={(evt) => {
          evt.currentTarget.setPointerCapture(evt.pointerId)
          drag.current = { x: evt.clientX, y: evt.clientY }
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={(evt: WheelEvent<HTMLDivElement>) => zoomTo(zoom * (evt.deltaY < 0 ? 1.1 : 1 / 1.1))}
      >
        <img
          src={source.url}
          alt=""
          draggable={false}
          className={s.image}
          style={{ left: -square.x * k, top: -square.y * k, width: source.width * k, height: source.height * k }}
        />
        <span className={s.ring} />
      </div>
      <Slider label={t('Приблизить')} className={s.zoom} value={(zoom - 1) / (MAX_ZOOM - 1)} data-testid="avatar-zoom" onChange={(value) => zoomTo(1 + value * (MAX_ZOOM - 1))} />
      <Text tone="muted" size="s">
        {t('Двигайте картинку мышью, приближайте ползунком или колёсиком.')}
        {source.animated && t(' Анимация останется анимацией.')}
      </Text>
      {source.flattened && <Notice data-testid="avatar-flattened">{t('Анимация больше 2 МБ: аватаркой станет её первый кадр.')}</Notice>}
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" data-testid="avatar-cancel" disabled={busy} onClick={onCancel}>
          {t('Отмена')}
        </Button>
        <Button data-testid="avatar-save" disabled={busy} onClick={() => onSave(square)}>
          {t('Поставить')}
        </Button>
      </DialogActions>
    </div>
  )
}
