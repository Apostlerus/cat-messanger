// Что считать сообщением из одних смайликов. Сам набор смайликов для панели лежит у того, кто её показывает
// (features/pick-emoji)

// Сколько смайликов подряд ещё рисуется крупно
const BIG_LIMIT = 3

// Только знаки, из которых складываются смайлики: сами картинки, оттенки кожи, склейка и признак цветного вида
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|\s)+$/u
const HAS_EMOJI = /\p{Extended_Pictographic}/u
const SPACE = /^\s+$/

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// Сообщение из одних смайликов, не больше трёх: такое рисуется крупно, как принято в мессенджерах
export function emojiOnly(text: string): boolean {
  if (text.length > 64 || !EMOJI_ONLY.test(text) || !HAS_EMOJI.test(text)) return false
  let count = 0
  for (const part of graphemes.segment(text)) {
    if (!SPACE.test(part.segment)) count++
  }
  return count <= BIG_LIMIT
}
