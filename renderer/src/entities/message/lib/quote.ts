import { stickerOf } from './sticker'

// Что показать в цитате вместо сообщения, в одну строку: начало текста; у стикера — его название,
// у картинки — что это картинка
export function quoteText(text: string, image: boolean): string {
  const sticker = image ? null : stickerOf(text)
  if (sticker !== null) return 'Стикер «' + sticker.title + '»'
  const line = text.replace(/\s+/g, ' ').trim()
  if (line === '') return image ? 'Картинка' : '…'
  return image ? 'Картинка: ' + line : line
}

// Можно ли исправить сообщение: своё, не стикер
export const editable = (text: string, image: boolean) => image || stickerOf(text) === null
