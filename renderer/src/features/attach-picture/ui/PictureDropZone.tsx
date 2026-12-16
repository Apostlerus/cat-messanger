import { useEffect, useRef, useState, type DragEvent } from 'react'
import { cx, Text } from '@/shared/ui'
import { draggedKind, pictureFromDrop, type Dragged } from '../lib/prepare'
import s from './PictureDropZone.module.css'

interface Props {
  // Почему картинку сейчас не приложить, словами для человека; null — можно
  blocked: string | null
  onPick: (file: File) => void
}

// Что сказать, пока файл держат над чатом
const SAY: Record<Exclude<Dragged, null>, string> = {
  picture: 'Отпустите, чтобы приложить картинку',
  file: 'Это не картинка. Подходят JPEG, PNG, WebP и GIF'
}

// Картинку можно бросить мышью на любое место чата: на ленту, шапку или поле ввода.
// Зона ставится внутрь чата последней и ждёт, когда над ним появится файл. Тогда она накрывает чат подсказкой
// и сама ловит бросок. Выделенный текст сюда не попадает: его по-прежнему принимает поле ввода
export function PictureDropZone({ blocked, onPick }: Props) {
  const zone = useRef<HTMLDivElement>(null)
  const [dragged, setDragged] = useState<Dragged>(null)

  useEffect(() => {
    const chat = zone.current?.parentElement
    if (!chat) return
    const enter = (evt: globalThis.DragEvent) => {
      if (evt.dataTransfer === null) return
      const kind = draggedKind(evt.dataTransfer)
      if (kind === null) return
      evt.preventDefault()
      setDragged(kind)
    }
    chat.addEventListener('dragenter', enter)
    return () => chat.removeEventListener('dragenter', enter)
  }, [])

  const over = (evt: DragEvent<HTMLDivElement>) => {
    evt.preventDefault()
    // Когда приложить нельзя, бросок не принимается: Windows показывает перечёркнутый курсор
    evt.dataTransfer.dropEffect = blocked === null ? 'copy' : 'none'
  }
  const drop = (evt: DragEvent<HTMLDivElement>) => {
    evt.preventDefault()
    setDragged(null)
    if (blocked !== null) return
    const file = pictureFromDrop(evt.dataTransfer)
    if (file !== null) onPick(file)
  }

  const tone = blocked !== null ? 'muted' : dragged === 'picture' ? 'accent' : 'warning'
  return (
    <div
      ref={zone}
      className={cx(s.root, dragged !== null && s.shown, tone === 'accent' && s.ready)}
      data-testid="picture-drop"
      data-dragged={dragged ?? undefined}
      data-blocked={blocked !== null}
      onDragOver={over}
      onDragLeave={() => setDragged(null)}
      onDrop={drop}
    >
      {dragged !== null && (
        <Text as="div" size="l" weight="medium" tone={tone} className={s.text} data-testid="picture-drop-text">
          {blocked ?? SAY[dragged]}
        </Text>
      )}
    </div>
  )
}
