import { Fragment, useMemo, type ReactNode } from 'react'
import { Text } from 'react-native'
import requireNativeTextEffect from 'react-native/Libraries/Text/requireNativeTextEffect'
import { emojiParts, emojiSpans } from '@/shared/emoji'

// Картинку рисует сама надпись, прямо в строке (EmojiSpan.kt). Знак или код «:)» остаётся в тексте: его читают вслух,
// копируют и ищут как обычный. at — которая это картинка: без него две одинаковые подряд стали бы одной
const Picture = requireNativeTextEffect<{ name: string; at: number }>('kot-emoji')

// Сколько места займёт надпись, React Native запоминает по её словам и шрифту, а о картинках в ней не знает. Безвредный
// предел роста шрифта отличает для него строку с картинкой от такой же без неё
const MARK = 9

// Больше картинок в одну надпись не ставим, дальше рисует шрифт Android. Иначе сообщение из тысяч смайликов, а такое может
// прислать кто угодно, останавливало бы телефон. То же число — у поля ввода (EmojiArt.kt)
const MANY = 200

// Надпись стоит из кусков, например со ссылками между ними: сколько картинок отвести каждому, чтобы на всю вышло не больше
export function emojiShares(texts: string[]): number[] {
  if (texts.length === 1) return [MANY]
  let left = MANY
  return texts.map((text) => {
    const share = left
    left -= emojiSpans(text, share).length
    return share
  })
}

// Текст, в котором эмодзи и «аськины» смайлики нарисованы картинками Kot, а не шрифтом Android. Стоит внутри Text.
// most — сколько картинок поставить, не больше. paint — чем показать слова между ними, например с подсветкой найденного:
// at — где они стоят в тексте
export function EmojiText({ text, most = MANY, paint }: { text: string; most?: number; paint?: (words: string, at: number) => ReactNode }) {
  const parts = useMemo(() => emojiParts(text, most), [text, most])
  let end = 0
  return parts.map((part, index) => {
    const at = end
    if (typeof part === 'string') {
      end += part.length
      return paint === undefined ? part : <Fragment key={index}>{paint(part, at)}</Fragment>
    }
    end += part.text.length
    return (
      <Picture key={index} name={part.url} at={index}>
        <Text maxFontSizeMultiplier={MARK}>{part.text}</Text>
      </Picture>
    )
  })
}
