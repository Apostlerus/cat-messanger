import { fluentUrl } from './fluent'
import { icqCodes, icqOf } from './icq'
import { emojiOnly, emojiSigns } from './signs'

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

// Смайлики-картинки текста по порядку, не больше most. Дальше текст и не смотрим: прислать могут и тысячи подряд.
// Коды и знаки Юникода общих букв не имеют, поэтому ищутся порознь, каждые за один проход
export function emojiSpans(text: string, most = Infinity): EmojiSpan[] {
  const out: EmojiSpan[] = []
  const codes = icqCodes()
  const signs = emojiSigns()
  let code = codes.exec(text)
  let sign = signs.exec(text)
  while (out.length < most) {
    if (code !== null && (sign === null || code.index < sign.index)) {
      const smiley = icqOf(code)
      out.push({
        text: code[0],
        url: smiley.url,
        title: smiley.title + '  ' + smiley.code,
        size: { width: smiley.width, height: smiley.height },
        start: code.index,
        end: code.index + code[0].length
      })
      code = codes.exec(text)
    } else if (sign !== null) {
      // Картинками становятся те, что есть в наборе Fluent
      const url = fluentUrl(sign[0])
      if (url !== null) out.push({ text: sign[0], url, title: '', size: null, start: sign.index, end: sign.index + sign[0].length })
      sign = signs.exec(text)
    } else break
  }
  return out
}

// Текст по кускам: где смайлики-картинки, где текст
export function emojiParts(text: string, most?: number): EmojiPart[] {
  const out: EmojiPart[] = []
  let last = 0
  for (const { start, end, ...picture } of emojiSpans(text, most)) {
    if (start > last) out.push(text.slice(last, start))
    out.push(picture)
    last = end
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

// Сообщение из одних смайликов, не больше трёх: рисуется крупно. Аськины коды считаются смайликами
export function bigEmoji(text: string): boolean {
  return text.length <= 100 && emojiOnly(text.replace(icqCodes(), '😀'))
}
