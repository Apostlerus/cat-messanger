import { useMemo } from 'react'
import { emojiParts } from './parse'
import { fluentUrl } from './fluent'
import s from './Emoji.module.css'

// Смайлик картинкой. Сам знак (или код «:)») остаётся в тексте, только невидимым:
// его выделяют, копируют и ищут как обычный текст
function EmojiSpan({ text, url, title }: { text: string; url: string; title: string }) {
  return (
    <span className={s.emoji} style={{ backgroundImage: `url("${url}")` }} title={title || undefined} data-testid="emoji" data-emoji={text}>
      <span className={s.text}>{text}</span>
    </span>
  )
}

// Текст, в котором смайлики нарисованы картинками Kot, а не шрифтом Windows
export function EmojiText({ text }: { text: string }) {
  const parts = useMemo(() => emojiParts(text), [text])
  return (
    <>
      {parts.map((part, index) => (typeof part === 'string' ? part : <EmojiSpan key={index} {...part} />))}
    </>
  )
}

// Один смайлик Юникода: картинкой, если она есть, иначе так, как рисует Windows. Для плиток панели
export function EmojiImage({ emoji }: { emoji: string }) {
  const url = fluentUrl(emoji)
  return url === null ? <>{emoji}</> : <EmojiSpan text={emoji} url={url} title="" />
}
