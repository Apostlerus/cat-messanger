import { spoken, t } from '@/shared/lang'
import { type Card, type FeedEntry } from '../model/types'
import { isOwnSticker, stickerOf } from './sticker'

// Цитата занимает строку. Больше знаков ни на одном экране в неё не поместится, а раскладывался бы весь текст
const LINE = 1000

// Что показать в цитате вместо сообщения, в одну строку: начало текста; у стикера — его название,
// у картинки — что это картинка
export function quoteText(text: string, image: boolean): string {
  if (isOwnSticker(text, image)) return t('Стикер')
  const sticker = image ? null : stickerOf(text)
  if (sticker !== null) return t('Стикер «{label}»', { label: sticker.label })
  const line = (image ? text : spoken(text)).slice(0, LINE).replace(/\s+/g, ' ').trim()
  if (line === '') return image ? t('Картинка') : '…'
  return image ? t('Картинка: {line}', { line }) : line
}

// Название карточки; пустое — чем она является
function cardTitle(card: Card): string {
  if (card.kind === 'todo') return card.title || t('Список дел')
  if (card.kind === 'remind') return card.text || t('Напоминание')
  return card.title || t('Пароль')
}

// Самому сообщению — имя в одну строку: по нему видно, что удаляют. Файл называется именем файла, карточка — заголовком
export function entryTitle({ text, image, file, voice, card }: Pick<FeedEntry, 'text' | 'image' | 'file' | 'voice' | 'card'>): string {
  if (card !== null) return cardTitle(card)
  if (voice !== null) return t('Голосовое сообщение')
  if (file !== null) return file.name
  return quoteText(text, image !== null)
}

// Можно ли исправить текст сообщения: это не стикер, не голосовое и не карточка чата «Сохранённые» (её правят
// в своём окошке). У картинки и файла правится подпись
export function editable(entry: { text: string; image: unknown; file?: unknown; voice?: unknown; card?: unknown }): boolean {
  if (entry.card !== null && entry.card !== undefined) return false
  if (entry.voice !== null && entry.voice !== undefined) return false
  if (entry.image !== null && entry.image !== undefined) return !isOwnSticker(entry.text, true)
  if (entry.file !== null && entry.file !== undefined) return true
  return stickerOf(entry.text) === null
}
