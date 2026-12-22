import { type ComponentProps, type HTMLAttributes, type MouseEvent } from 'react'
import { cx } from '../lib/cx'
import s from './Link.module.css'

// Страницу открывает тот, кто поставил ссылку (onOpen): само окно по ссылкам не ходит
const opener = (onOpen: () => void) => (evt: MouseEvent) => {
  evt.preventDefault()
  evt.stopPropagation()
  onOpen()
}

interface LinkProps extends Omit<ComponentProps<'a'>, 'onClick'> {
  onOpen: () => void
}

// Ссылка в тексте
export function Link({ onOpen, className, ...rest }: LinkProps) {
  return <a className={cx(s.link, className)} draggable={false} rel="noreferrer" onClick={opener(onOpen)} {...rest} />
}

// Упоминание в тексте: «@Имя». strong — зовут самого человека
export function Mention({ strong = false, className, ...rest }: HTMLAttributes<HTMLSpanElement> & { strong?: boolean }) {
  return <span className={cx(s.mention, strong && s.mentionStrong, className)} {...rest} />
}

interface LinkCardProps extends Omit<HTMLAttributes<HTMLAnchorElement>, 'title' | 'onClick'> {
  href: string
  // Имя сайта, заголовок страницы и её описание; пустого не видно
  site: string
  title: string
  text: string
  // Картинка со страницы: место под неё отводится по размерам раньше, чем придёт она сама (url === null)
  image: { url: string | null; width: number; height: number } | null
  onOpen: () => void
}

// Уже этой картинка стоит справа маленькой, шире — под текстом во всю карточку
const WIDE = 300

// Карточка страницы под сообщением: сайт, заголовок, описание и картинка. Нажимается вся
export function LinkCard({ site, title, text, image, onOpen, className, ...rest }: LinkCardProps) {
  const wide = image !== null && image.width >= WIDE
  const picture = image !== null && (
    <span className={wide ? s.picture : s.thumb} style={wide ? { aspectRatio: image.width + ' / ' + image.height } : undefined}>
      {image.url !== null && <img src={image.url} alt="" draggable={false} />}
    </span>
  )
  return (
    <a className={cx(s.card, className)} draggable={false} rel="noreferrer" onClick={opener(onOpen)} {...rest}>
      <span className={s.words}>
        <span className={s.site}>{site}</span>
        {title !== '' && <span className={s.title}>{title}</span>}
        {text !== '' && <span className={s.text}>{text}</span>}
      </span>
      {picture}
    </a>
  )
}
