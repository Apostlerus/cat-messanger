// Эмодзи и «аськины» смайлики картинками, те же, что в окне на компьютере. Узнаёт их общий код (renderer/src/shared/emoji),
// рисует Android: в надписях EmojiSpan.kt, в поле ввода FieldView.kt
import { ICQ_CODES, ICQ_SMILEYS, ONE_EMOJI } from '@/shared/emoji'
import { startEmoji } from '~/shared/native'

// Правила для поля ввода. С этой же минуты надписи умеют рисовать картинки
startEmoji(
  ICQ_CODES,
  ICQ_SMILEYS.map((one) => one.id),
  ONE_EMOJI
)

export { emojiShares, EmojiText } from './EmojiText'
export { EmojiField, type EmojiFieldHandle } from './EmojiField'
