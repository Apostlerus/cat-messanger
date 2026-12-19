// То же, что emoji.ts, для телефона (mobile): движок Hermes не умеет делить текст на видимые знаки (Intl.Segmenter),
// поэтому смайлики считает правило. Других знаков после проверки EMOJI_ONLY в тексте уже нет
const BIG_LIMIT = 3

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200D|\uFE0F|\s)+$/u
const ONE = /\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F)*(?:\u200D\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F)*)*/gu

export function emojiOnly(text: string): boolean {
  if (text.length > 64 || !EMOJI_ONLY.test(text)) return false
  const found = text.match(ONE)
  return found !== null && found.length <= BIG_LIMIT
}
