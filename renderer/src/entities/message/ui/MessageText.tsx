import { useMemo } from 'react'
import { openLink } from '@/shared/api'
import { EmojiText } from '@/shared/emoji'
import { Link, Mention } from '@/shared/ui'
import { mentionTitle, textParts } from '../lib/textParts'
import { type FeedEntry } from '../model/types'

// Текст сообщения: ссылки нажимаются, упоминания выделены, смайлики нарисованы картинками Kot.
// nameOf — как назвать человека по адресу: для подсказки у упоминания
export function MessageText({ entry, nameOf }: { entry: Pick<FeedEntry, 'text' | 'mentions' | 'call'>; nameOf: (address: string) => string }) {
  const parts = useMemo(() => textParts(entry), [entry])
  return (
    <>
      {parts.map((part) =>
        part.kind === 'link' ? (
          <Link key={part.start} href={part.url} title={part.url} data-testid="message-link" onOpen={() => openLink(part.url)}>
            {part.text}
          </Link>
        ) : part.kind === 'mention' ? (
          <Mention key={part.start} strong={part.strong} title={mentionTitle(part.who, nameOf)} data-testid="message-mention" data-who={part.who} data-strong={part.strong}>
            {part.text}
          </Mention>
        ) : (
          <EmojiText key={part.start} text={part.text} />
        )
      )}
    </>
  )
}
