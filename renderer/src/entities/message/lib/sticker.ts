import { STICKERS, type Sticker } from '../config/stickers'

export { isOwnSticker } from '@/shared/lang'

// Текст, которым стикер уходит собеседнику
export const stickerText = (sticker: Sticker) => '\u{1F431} Стикер: ' + sticker.title

const BY_TEXT = new Map(STICKERS.map((sticker) => [stickerText(sticker), sticker]))

// Встроенный ли это стикер. Только при полном совпадении: слова вокруг или незнакомое название — обычный текст
export const stickerOf = (text: string): Sticker | null => BY_TEXT.get(text) ?? null
