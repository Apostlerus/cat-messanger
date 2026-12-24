import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { ImageFrame, ImageFrameNote } from '@/shared/ui'
import { usePicture } from '../lib/usePicture'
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
  const { state, url, spoil } = usePicture(chatId, entry)
  if (image === null) return null

  const scale = Math.min(1, BOX / image.width, BOX / image.height)
  return (
    <ImageFrame
      width={Math.max(48, Math.round(image.width * scale))}
      ratio={image.width + ' / ' + image.height}
      flush={flush}
      data-testid="message-picture"
      data-state={state}
      data-width={image.width}
      data-height={image.height}
      data-mime={image.mime}
    >
      {url !== null && <img src={url} alt={t('Картинка')} title={t('Открыть крупно')} onClick={() => onOpen(url)} onError={spoil} />}
      {state === 'wanted' && (
        <ImageFrameNote data-testid="picture-note" title={t('Картинка придёт, когда в сети окажется устройство, у которого она есть')}>
          {t('Картинка загружается, {size}', { size: formatSize(image.size) })}
        </ImageFrameNote>
      )}
      {state === 'bad' && <ImageFrameNote data-testid="picture-note">{t('Картинку не удалось прочитать')}</ImageFrameNote>}
    </ImageFrame>
  )
}
