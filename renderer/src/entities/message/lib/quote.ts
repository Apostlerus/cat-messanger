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

// Можно ли исправить текст сообщения: это не стикер, не голосовое и не карточка чата «Сохранённые» (её правят
// в своём окошке). У картинки и файла правится подпись
export function editable(entry: { text: string; image: unknown; file?: unknown; voice?: unknown; card?: unknown }): boolean {
  if (entry.card !== null && entry.card !== undefined) return false
  if (entry.voice !== null && entry.voice !== undefined) return false
  if ((entry.image !== null && entry.image !== undefined) || (entry.file !== null && entry.file !== undefined)) return true
  return stickerOf(entry.text) === null
}
