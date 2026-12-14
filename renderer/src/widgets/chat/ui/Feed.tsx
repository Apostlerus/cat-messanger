import { type RefObject } from 'react'
import { eventText, personName, personOf, type GroupPerson } from '@/entities/chat'
import { layoutFeed, MessageBubble, type FeedEntry } from '@/entities/message'
import { Button, Pill } from '@/shared/ui'
import s from './Feed.module.css'

interface Props {
  chatId: string
  entries: FeedEntry[]
  // Люди группы, вместе с ушедшими: по ним подписаны сообщения. В чате на двоих список пуст
  people: GroupPerson[]
  // Что сказать, когда лента пуста
  empty: string
  // В ленте есть записи раньше показанных
  hasEarlier: boolean
  onEarlier: () => void
  // Прокручиваемая область: за ней следит тот, кто держит ленту внизу
  scroller: RefObject<HTMLDivElement | null>
  onScroll: () => void
  // Нажали на картинку в сообщении
  onOpenPicture: (url: string) => void
}

// Лента сообщений: разделители дней, пачки сообщений одного человека и кнопка «Показать более ранние».
// В группе у чужих сообщений ещё имя и кружок автора, а между ними — события: кто вступил, кто вышел
export function Feed({ chatId, entries, people, empty, hasEarlier, onEarlier, scroller, onScroll, onOpenPicture }: Props) {
  // Своё сообщение и чат на двоих подписи не требуют: там и так видно, чьё оно
  const authorOf = (entry: FeedEntry) => {
    if (entry.author === null || entry.mine) return null
    const person = personOf(people, entry.author) ?? { address: entry.author, name: '', contactName: '' }
    return { address: entry.author, name: personName(person), short: person.contactName || person.name }
  }
  return (
    <div className={s.root} ref={scroller} onScroll={onScroll} data-testid="feed">
      {hasEarlier && (
        <Button variant="soft" className={s.earlier} onClick={onEarlier}>
          Показать более ранние
        </Button>
      )}
      {entries.length === 0 && (
        <div className={s.empty}>
          <Pill>{empty}</Pill>
        </div>
      )}
      {layoutFeed(entries).map(({ entry, day, head, tail }) => (
        <div key={entry.pos} className={tail ? s.last : s.row}>
          {day !== null && (
            <div className={s.day}>
              <Pill>{day}</Pill>
            </div>
          )}
          {entry.event !== null ? (
            <div className={s.event} data-testid="group-event" data-kind={entry.event.kind}>
              <Pill weight="normal">{eventText(entry.event, entry.author, people)}</Pill>
            </div>
          ) : (
            <MessageBubble entry={entry} chatId={chatId} head={head} tail={tail} author={authorOf(entry)} onOpenPicture={onOpenPicture} />
          )}
        </div>
      ))}
    </div>
  )
}
