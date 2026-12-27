import { STICKER_SETS, type CollectionKind, type StickerSet } from '@/entities/message'
import { EMOJI } from '../config/emoji'

// Раздел панели: смайлики, стикеры или свои гифки
export type PanelSection = 'emoji' | 'stickers' | 'gifs'

// Вкладка «аськиных» смайликов: стоит после групп Юникода
export const ICQ_GROUP = 'icq'

// Вкладка стикеров: встроенный набор или свои
export type StickerTab = StickerSet | 'own'

// Где панель была в последний раз: там она и откроется. Помнится, пока открыто окно. group — EMOJI или ICQ_GROUP
export const place: { section: PanelSection; group: string; set: StickerTab } = {
  section: 'emoji',
  group: EMOJI[0].id,
  set: STICKER_SETS[0].id
}

// Следующий раз панель откроется на своих гифках или стикерах: после того как картинку взяли из переписки, их показывают
export const showOwn = (kind: CollectionKind) => {
  place.section = kind
  if (kind === 'stickers') place.set = 'own'
}
