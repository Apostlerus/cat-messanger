import { useEffect, useState } from 'react'
import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { ImageFrame, ImageFrameNote } from '@/shared/ui'
import { loadPicture } from '../lib/pictureCache'
import { type FeedEntry } from '../model/types'

// Картинка в ленте занимает не больше такого квадрата, пропорции сохраняются
const BOX = 320

interface Props {
  chatId: string
  entry: FeedEntry
  // Под картинкой в пузыре ничего нет: отступ снизу не нужен
  flush: boolean
  // Нажали на картинку: открыть её крупно. Передаётся её адрес data:
  onOpen: (url: string) => void
}

// Картинка внутри сообщения. Место под неё отведено сразу, по размерам из сообщения:
// когда она загрузится, лента не дёрнется
export function MessagePicture({ chatId, entry, flush, onOpen }: Props) {
  const image = entry.image
  const [url, setUrl] = useState<string | null>(null)
  const [broken, setBroken] = useState(false)
  const stored = image === null ? null : image.state

  useEffect(() => {
    // Картинка лежит на устройстве: берём её у ядра. Пока её нет, ждём: когда она скачается,
    // ядро сообщит об изменении ленты, и состояние станет ready
    if (stored !== 'ready') return
    let alive = true
    loadPicture(chatId, entry).then(
      (value) => {
        if (alive) setUrl(value)
      },
      () => {
        if (alive) setBroken(true)
      }
    )
    return () => {
      alive = false
    }
  }, [chatId, entry.id, entry.pos, stored])

  if (image === null) return null

  const scale = Math.min(1, BOX / image.width, BOX / image.height)
  const width = Math.max(48, Math.round(image.width * scale))
  // Что показать: саму картинку, ожидание или отказ
  const state = stored === 'bad' || broken ? 'bad' : url === null ? 'wanted' : 'ready'

  return (
    <ImageFrame
      width={width}
      ratio={image.width + ' / ' + image.height}
      flush={flush}
      data-testid="message-picture"
      data-state={state}
      data-width={image.width}
      data-height={image.height}
      data-mime={image.mime}
    >
      {state === 'ready' && url !== null && (
        <img src={url} alt={t('Картинка')} title={t('Открыть крупно')} onClick={() => onOpen(url)} onError={() => setBroken(true)} />
      )}
      {state === 'wanted' && (
        <ImageFrameNote data-testid="picture-note" title={t('Картинка придёт, когда в сети окажется устройство, у которого она есть')}>
          {t('Картинка загружается, {size}', { size: formatSize(image.size) })}
        </ImageFrameNote>
      )}
      {state === 'bad' && <ImageFrameNote data-testid="picture-note">{t('Картинку не удалось прочитать')}</ImageFrameNote>}
    </ImageFrame>
  )
}
