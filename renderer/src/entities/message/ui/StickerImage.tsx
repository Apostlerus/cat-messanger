import { t } from '@/shared/lang'
import { cx } from '@/shared/ui'
import { type Sticker } from '../config/stickers'
import s from './StickerImage.module.css'

interface Props {
  sticker: Sticker
  // chat — в ленте; tile — в панели выбора, по размеру плитки
  size: 'chat' | 'tile'
}

// Рисунок стикера. Что на нём, сказано словами для тех, кто его не видит
export function StickerImage({ sticker, size }: Props) {
  return <img className={cx(s.root, s[size])} src={sticker.url} alt={t('Стикер «{label}»', { label: sticker.label })} draggable={false} />
}
