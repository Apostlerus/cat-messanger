import { type CSSProperties } from 'react'
import { t } from '@/shared/lang'
import { Clickable, ImageFrame, ImageFrameNote } from '@/shared/ui'
import { usePicture } from '../lib/usePicture'
import { type FeedEntry } from '../model/types'
import s from './OwnSticker.module.css'

// Стикер в ленте занимает не больше такого квадрата: столько же, сколько встроенный (StickerImage). Уже этого он не
// бывает: внизу на нём стоит время
const BOX = 176
const LEAST = 96

interface Props {
  chatId: string
  entry: FeedEntry
  // Нажали: взять стикер себе или показать свои
  onClick: () => void
}

// Свой стикер в сообщении (core/stickers.js): картинка без рамки и без пузыря, прозрачное в ней остаётся прозрачным
export function OwnSticker({ chatId, entry, onClick }: Props) {
  const image = entry.image
  const { state, url, spoil } = usePicture(chatId, entry)
  if (image === null) return null

  const scale = Math.min(1, BOX / image.width, BOX / image.height)
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  if (url === null) {
    return (
      <ImageFrame width={Math.max(LEAST, width)} ratio={Math.max(LEAST, width) + ' / ' + Math.max(LEAST, height)} flush data-testid="message-picture" data-state={state}>
        <ImageFrameNote data-testid="picture-note" title={state === 'bad' ? undefined : t('Стикер придёт, когда в сети окажется устройство, у которого он есть')}>
          {state === 'bad' ? t('Стикер не удалось прочитать') : t('Стикер загружается')}
        </ImageFrameNote>
      </ImageFrame>
    )
  }
  return (
    <Clickable className={s.root} style={{ '--sticker-width': width + 'px', '--sticker-height': height + 'px' } as CSSProperties} title={t('Добавить к себе или выбрать из своих')} data-testid="message-sticker" onClick={onClick}>
      <img className={s.picture} src={url} alt={t('Стикер')} draggable={false} onError={spoil} />
    </Clickable>
  )
}
