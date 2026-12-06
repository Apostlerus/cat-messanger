import { type RefObject } from 'react'
import { layoutFeed, MessageBubble, type FeedEntry } from '@/entities/message'
import { Button, Pill } from '@/shared/ui'
import s from './Feed.module.css'

interface Props {
  chatId: string
  entries: FeedEntry[]
  // В ленте есть записи раньше показанных
  hasEarlier: boolean
  onEarlier: () => void
  // Прокручиваемая область: за ней следит тот, кто держит ленту внизу
  scroller: RefObject<HTMLDivElement | null>
  onScroll: () => void
  // Нажали на картинку в сообщении
  onOpenPicture: (url: string) => void
}

// Лента сообщений: разделители дней, пачки сообщений одного человека и кнопка «Показать более ранние»
export function Feed({ chatId, entries, hasEarlier, onEarlier, scroller, onScroll, onOpenPicture }: Props) {
  return (
    <div className={s.root} ref={scroller} onScroll={onScroll} data-testid="feed">
      {hasEarlier && (
        <Button variant="soft" className={s.earlier} onClick={onEarlier}>
          Показать более ранние
        </Button>
      )}
      {entries.length === 0 && (
        <div className={s.empty}>
          <Pill>Сообщений пока нет.</Pill>
        </div>
      )}
      {layoutFeed(entries).map(({ entry, day, tail }) => (
        <div key={entry.pos} className={tail ? s.last : s.row}>
          {day !== null && (
            <div className={s.day}>
              <Pill>{day}</Pill>
            </div>
          )}
          <MessageBubble entry={entry} chatId={chatId} tail={tail} onOpenPicture={onOpenPicture} />
        </div>
      ))}
    </div>
  )
}
