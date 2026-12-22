import { STICKER_SETS, type StickerSet } from '@/entities/message'
import { EMOJI } from '../config/emoji'

// Раздел панели: смайлики, стикеры или свои гифки
export type PanelSection = 'emoji' | 'stickers' | 'gifs'

// Где панель была в последний раз: там она и откроется. Помнится, пока открыто окно
export const place: { section: PanelSection; group: string; set: StickerSet } = {
  section: 'emoji',
  group: EMOJI[0].id,
  set: STICKER_SETS[0].id
}

// Следующий раз панель откроется на своих гифках: после «В гифки» их показывают
export const showGifs = () => {
  place.section = 'gifs'
}
