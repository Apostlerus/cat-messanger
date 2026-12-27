// Что в тексте считать смайликом Юникода: картинка, за ней оттенок кожи и признак цветного вида, и другие картинки,
// склеенные с ней («🐈‍⬛»). Правило одно на всех: окно, телефон (mobile) и его поле ввода, которое узнаёт смайлики само,
// без JavaScript (EmojiArt.kt). Поэтому здесь не Intl.Segmenter: в телефоне его нет
const PICTURE = '\\p{Extended_Pictographic}(?:\\p{Emoji_Modifier}|\\uFE0F)*'
export const ONE_EMOJI = `${PICTURE}(?:\\u200D${PICTURE})*`

// Ищет смайлики по порядку, следующий с каждым exec
export const emojiSigns = () => new RegExp(ONE_EMOJI, 'gu')

// Сколько смайликов подряд ещё рисуется крупно
const BIG_LIMIT = 3

// Только знаки, из которых складываются смайлики: сами картинки, оттенки кожи, склейка и признак цветного вида
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200D|\uFE0F|\s)+$/u

// Сообщение из одних смайликов, не больше трёх: такое рисуется крупно, как принято в мессенджерах
export function emojiOnly(text: string): boolean {
  if (text.length > 64 || !EMOJI_ONLY.test(text)) return false
  const count = [...text.matchAll(emojiSigns())].length
  return count > 0 && count <= BIG_LIMIT
}
