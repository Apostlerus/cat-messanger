import { useMemo, type CSSProperties } from 'react'
import { emojiParts, type EmojiPicture } from './parse'
import { fluentUrl } from './fluent'
import s from './Emoji.module.css'

// Размер смайлика в стиле. Пиксельный «аськин» — по своему рисунку, в em: при обычном шрифте точка в точку,
// в сообщении из одних смайликов вырастает вместе со шрифтом
export function pictureStyle({ url, size }: Pick<EmojiPicture, 'url' | 'size'>): CSSProperties {
  const style: Record<string, string> = { backgroundImage: `url("${url}")` }
  if (size !== null) {
    style['--w'] = String(size.width)
    style['--h'] = String(size.height)
  }
  return style as CSSProperties
}

// Смайлик картинкой. Сам знак (или код «:)») остаётся в тексте, только невидимым:
// его выделяют, копируют и ищут как обычный текст
function EmojiSpan(picture: EmojiPicture) {
  return (
    <span
      className={picture.size === null ? s.emoji : s.pixel}
      style={pictureStyle(picture)}
      title={picture.title || undefined}
      data-testid="emoji"
      data-emoji={picture.text}
    >
      <span className={s.text}>{picture.text}</span>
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
  return url === null ? <>{emoji}</> : <EmojiSpan text={emoji} url={url} title="" size={null} />
}
