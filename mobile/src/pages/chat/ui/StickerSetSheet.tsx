import { useWindowDimensions } from 'react-native'
import { STICKER_SETS, type Sticker } from '@/entities/message'
import { t } from '@/shared/lang'
import { Sheet } from '~/shared/ui'
import { StickerGrid } from './StickerGrid'

interface Props {
  // Стикер, по которому нажали в переписке: отмечен среди остальных
  sticker: Sticker
  // Отправить выбранный; null — писать в этот чат сейчас нельзя, набор можно только посмотреть
  onPick: ((sticker: Sticker) => void) | null
  onClose: () => void
}

// Весь набор стикеров: открывается нажатием на стикер в переписке
export function StickerSetSheet({ sticker, onPick, onClose }: Props) {
  // Ширина панели снизу без её полей (Sheet)
  const width = Math.min(useWindowDimensions().width, 560) - 32
  const title = STICKER_SETS.find((one) => one.id === sticker.set)?.title ?? ''
  return (
    <Sheet title={onPick === null ? t('Стикеры «{title}»', { title }) : t('Стикеры «{title}»: нажатие сразу отправляет', { title })} testID="sticker-set" onClose={onClose}>
      <StickerGrid set={sticker.set} width={width} current={sticker.id} onPick={onPick} />
    </Sheet>
  )
}
