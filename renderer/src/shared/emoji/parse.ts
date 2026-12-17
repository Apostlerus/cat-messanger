import { emojiOnly } from '@/shared/lib'
import { fluentUrl } from './fluent'
import { icqCodes, icqOf } from './icq'

// Кусок текста: обычный текст или смайлик, который рисуется картинкой. У смайлика text — то, что в сообщении на самом деле
export type EmojiPart = string | { text: string; url: string; title: string }

const HAS_EMOJI = /\p{Extended_Pictographic}/u
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

// Знаки Юникода: те, что есть в наборе Fluent, становятся картинками, остальное — текстом
function unicodeParts(text: string, out: EmojiPart[]) {
  if (text === '') return
  if (!HAS_EMOJI.test(text)) {
    out.push(text)
    return
  }
  let plain = ''
  for (const { segment } of graphemes.segment(text)) {
    const url = HAS_EMOJI.test(segment) ? fluentUrl(segment) : null
    if (url === null) {
      plain += segment
      continue
    }
    if (plain !== '') out.push(plain)
    plain = ''
    out.push({ text: segment, url, title: '' })
  }
  if (plain !== '') out.push(plain)
}

// Текст по кускам: где смайлики-картинки, где текст
export function emojiParts(text: string): EmojiPart[] {
  const out: EmojiPart[] = []
  let last = 0
  for (const found of text.matchAll(icqCodes())) {
    const at = found.index ?? 0
    unicodeParts(text.slice(last, at), out)
    const smiley = icqOf(found)
    out.push({ text: found[0], url: smiley.url, title: smiley.title + '  ' + smiley.code })
    last = at + found[0].length
  }
  unicodeParts(text.slice(last), out)
  return out
}

// Сообщение из одних смайликов, не больше трёх: рисуется крупно. Аськины коды считаются смайликами
export function bigEmoji(text: string): boolean {
  return emojiOnly(text.replace(icqCodes(), '😀'))
}
