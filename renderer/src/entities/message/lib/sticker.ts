import { STICKERS, type Sticker } from '../config/stickers'

// Текст, которым стикер уходит собеседнику
export const stickerText = (sticker: Sticker) => '\u{1F431} Стикер: ' + sticker.title

const BY_TEXT = new Map(STICKERS.map((sticker) => [stickerText(sticker), sticker]))

// Стикер ли это сообщение. Только при полном совпадении: слова вокруг или незнакомое название — обычный текст
export const stickerOf = (text: string): Sticker | null => BY_TEXT.get(text) ?? null
