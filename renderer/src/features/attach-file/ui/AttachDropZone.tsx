import { useEffect, useRef, useState, type DragEvent } from 'react'
import { plural, t } from '@/shared/lang'
import { cx, Text } from '@/shared/ui'
import { draggedFiles, type Dragged } from '../lib/prepare'
import s from './AttachDropZone.module.css'

interface Props {
  // Почему сейчас ничего не приложить, словами для человека; null — можно
  blocked: string | null
  onPick: (files: File[]) => void
}

// Что сказать, пока файлы держат над чатом
function say({ kind, count }: Dragged): string {
  if (count > 1) return t('Отпустите, чтобы приложить {files}', { files: plural(count, '{n} файл|{n} файла|{n} файлов') })
  return kind === 'picture' ? t('Отпустите, чтобы приложить картинку') : t('Отпустите, чтобы приложить файл')
}

// Картинки и файлы можно бросить мышью на любое место чата: на ленту, шапку или поле ввода.
// Зона ставится внутрь чата последней и ждёт, когда над ним появится файл. Тогда она накрывает чат подсказкой
// и сама ловит бросок. Выделенный текст сюда не попадает: его по-прежнему принимает поле ввода
export function AttachDropZone({ blocked, onPick }: Props) {
  const zone = useRef<HTMLDivElement>(null)
  const [dragged, setDragged] = useState<Dragged | null>(null)

  useEffect(() => {
    const chat = zone.current?.parentElement
    if (!chat) return
    const enter = (evt: globalThis.DragEvent) => {
      if (evt.dataTransfer === null) return
      const files = draggedFiles(evt.dataTransfer)
      if (files === null) return
      evt.preventDefault()
      setDragged(files)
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
    const files = Array.from(evt.dataTransfer.files)
    if (blocked === null && files.length > 0) onPick(files)
  }

  const tone = blocked !== null ? 'muted' : 'accent'
  return (
    <div
      ref={zone}
      className={cx(s.root, dragged !== null && s.shown, tone === 'accent' && s.ready)}
      data-testid="picture-drop"
      data-dragged={dragged?.kind}
      data-blocked={blocked !== null}
      onDragOver={over}
      onDragLeave={() => setDragged(null)}
      onDrop={drop}
    >
      {dragged !== null && (
        <Text as="div" size="l" weight="medium" tone={tone} className={s.text} data-testid="picture-drop-text">
          {blocked ?? say(dragged)}
        </Text>
      )}
    </div>
  )
}
