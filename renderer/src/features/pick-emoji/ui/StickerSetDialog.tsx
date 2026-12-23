import { STICKER_SETS, STICKERS, StickerImage, type Sticker, type StickerSet } from '@/entities/message'
import { t } from '@/shared/lang'
import { Dialog, Text, TileButton } from '@/shared/ui'
import s from './StickerSetDialog.module.css'

interface Props {
  set: StickerSet
  // Стикер, по которому нажали в переписке: отмечен среди остальных
  current: string
  // Отправить выбранный; null — писать в этот чат сейчас нельзя, набор можно только посмотреть
  onSticker: ((sticker: Sticker) => void) | null
  onClose: () => void
}

// Весь набор стикеров: открывается нажатием на стикер в переписке
export function StickerSetDialog({ set, current, onSticker, onClose }: Props) {
  const title = STICKER_SETS.find((one) => one.id === set)?.title ?? ''
  const stickers = STICKERS.filter((one) => one.set === set)
  return (
    <Dialog title={t('Стикеры «{title}»', { title })} size="l" onClose={onClose}>
      {onSticker !== null && (
        <Text as="div" tone="muted">
          {t('Нажатие сразу отправляет')}
        </Text>
      )}
      <div className={s.grid} data-testid="sticker-set" data-set={set}>
        {stickers.map((sticker) => (
          <TileButton
            key={sticker.id}
            size="l"
            selected={sticker.id === current}
            disabled={onSticker === null}
            data-testid="sticker-set-item"
            data-sticker={sticker.id}
            title={sticker.label}
            onClick={() => onSticker?.(sticker)}
          >
            <StickerImage sticker={sticker} size="tile" />
          </TileButton>
        ))}
      </div>
    </Dialog>
  )
}
