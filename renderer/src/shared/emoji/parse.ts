import { emojiOnly } from '@/shared/lib'
import { fluentUrl } from './fluent'
import { icqCodes, icqOf } from './icq'

// Смайлик, который рисуется картинкой. text — то, что в сообщении на самом деле: знак Юникода или код «:)».
// У «аськиного» смайлика есть размер рисунка в точках: он пиксельный и бывает шире квадрата
export interface EmojiPicture {
  text: string
  url: string
  title: string
  size: { width: number; height: number } | null
}

// Кусок текста: обычный текст или смайлик-картинка
export type EmojiPart = string | EmojiPicture

// Смайлик-картинка и где он стоит в тексте: [start, end) в единицах строки JavaScript
export interface EmojiSpan extends EmojiPicture {
  start: number
  end: number
}

const HAS_EMOJI = /\p{Extended_Pictographic}/u
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// Знаки Юникода: те, что есть в наборе Fluent, становятся картинками. offset — где кусок стоит во всём тексте
function unicodeSpans(text: string, offset: number, out: EmojiSpan[]) {
  if (text === '' || !HAS_EMOJI.test(text)) return
  for (const { segment, index } of graphemes.segment(text)) {
    const url = HAS_EMOJI.test(segment) ? fluentUrl(segment) : null
    if (url === null) continue
    const start = offset + index
    out.push({ text: segment, url, title: '', size: null, start, end: start + segment.length })
  }
}

// Все смайлики-картинки текста по порядку
export function emojiSpans(text: string): EmojiSpan[] {
  const out: EmojiSpan[] = []
  let last = 0
  for (const found of text.matchAll(icqCodes())) {
    const at = found.index ?? 0
    unicodeSpans(text.slice(last, at), last, out)
    const smiley = icqOf(found)
    out.push({
      text: found[0],
      url: smiley.url,
      title: smiley.title + '  ' + smiley.code,
      size: { width: smiley.width, height: smiley.height },
      start: at,
      end: at + found[0].length
    })
    last = at + found[0].length
  }
  unicodeSpans(text.slice(last), last, out)
  return out
}

// Текст по кускам: где смайлики-картинки, где текст
export function emojiParts(text: string): EmojiPart[] {
  const out: EmojiPart[] = []
  let last = 0
  for (const { start, end, ...picture } of emojiSpans(text)) {
    if (start > last) out.push(text.slice(last, start))
    out.push(picture)
    last = end
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

// Сообщение из одних смайликов, не больше трёх: рисуется крупно. Аськины коды считаются смайликами
export function bigEmoji(text: string): boolean {
  return emojiOnly(text.replace(icqCodes(), '😀'))
}
