import { useMemo } from 'react'
import { openLink } from '@/shared/api'
import { EmojiText } from '@/shared/emoji'
import { linkSpans } from '@/shared/lib'
import { Link } from '@/shared/ui'

// Текст сообщения: ссылки нажимаются, смайлики нарисованы картинками Kot
export function MessageText({ text }: { text: string }) {
  const links = useMemo(() => linkSpans(text), [text])
  if (links.length === 0) return <EmojiText text={text} />
  return (
    <>
      {links.map((link, i) => (
        <span key={link.start}>
          <EmojiText text={text.slice(i === 0 ? 0 : links[i - 1].end, link.start)} />
          <Link href={link.url} title={link.url} data-testid="message-link" onOpen={() => openLink(link.url)}>
            {link.text}
          </Link>
        </span>
      ))}
      <EmojiText text={text.slice(links[links.length - 1].end)} />
    </>
  )
}
