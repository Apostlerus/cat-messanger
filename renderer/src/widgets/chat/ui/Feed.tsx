import { type ReactNode, type RefObject } from 'react'
import { eventText, personName, personOf, type GroupPerson, type Person } from '@/entities/chat'
import { layoutFeed, MessageBubble, type FeedEntry, type Sticker } from '@/entities/message'
import { t } from '@/shared/lang'
import { Button, cx, IconButton, Pill, SmileIcon } from '@/shared/ui'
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
  onOpenPicture: (entry: FeedEntry, url: string) => void
  // Как назвать человека по адресу: «Вы», имя собеседника, имя в группе
  nameOf: (address: string) => string
  // Меню сообщения: открыть у точки (x, y)
  onMenu: (entry: FeedEntry, x: number, y: number) => void
  // Нажали на цитату в ответе
  onQuote: (entry: FeedEntry) => void
  // Нажали на стикер
  onSticker: (sticker: Sticker) => void
  // Нажали на реакцию под сообщением
  onReact: (entry: FeedEntry, cat: string, mine: boolean) => void
  // Место сообщения, к которому только что перешли: оно подсвечено. null — такого нет
  flash: number | null
  // Чат «Сохранённые»: как нарисовать карточку (список дел, напоминание, пароль). Нет — это обычный чат
  cardOf?: (entry: FeedEntry) => ReactNode
}

// Лента сообщений: разделители дней, пачки сообщений одного человека и кнопка «Показать более ранние».
// В группе у чужих сообщений ещё имя и кружок автора, а между ними — события: кто вступил, кто вышел
export function Feed({ chatId, entries, people, empty, hasEarlier, onEarlier, scroller, onScroll, onOpenPicture, nameOf, onMenu, onQuote, onSticker, onReact, flash, cardOf }: Props) {
  // Своё сообщение и чат на двоих подписи не требуют: там и так видно, чьё оно
  const authorOf = (entry: FeedEntry) => {
    if (entry.author === null || entry.mine) return null
    const person: Person = personOf(people, entry.author) ?? { address: entry.author, name: '', contactName: '' }
    return { address: entry.author, name: personName(person), short: person.contactName || person.name, avatar: person.avatar ?? null }
  }
  return (
    <div className={s.root} ref={scroller} onScroll={onScroll} data-testid="feed">
      {/* Короткая переписка стоит внизу, у поля ввода, как в других мессенджерах; длинная прокручивается.
          Пустой чат — с надписью посередине */}
      <div className={cx(s.stack, entries.length === 0 && s.centered)}>
        <div>
          {hasEarlier && (
            <Button variant="soft" className={s.earlier} onClick={onEarlier}>
              {t('Показать более ранние')}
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
                <MessageBubble
                  entry={entry}
                  chatId={chatId}
                  head={head}
                  tail={tail}
                  author={authorOf(entry)}
                  onOpenPicture={onOpenPicture}
                  nameOf={nameOf}
                  onQuote={() => onQuote(entry)}
                  onSticker={onSticker}
                  onReact={(cat, mine) => onReact(entry, cat, mine)}
                  onMenu={(x, y) => onMenu(entry, x, y)}
                  flash={flash === entry.pos}
                  card={cardOf !== undefined && entry.card !== null ? cardOf(entry) : undefined}
                  ticked={cardOf === undefined}
                  action={
                    <IconButton
                      size="s"
                      label={t('Реакция, ответ и другое')}
                      data-testid="message-action"
                      onClick={(evt) => {
                        const box = evt.currentTarget.getBoundingClientRect()
                        onMenu(entry, box.left, box.bottom)
                      }}
                    >
                      <SmileIcon size={18} />
                    </IconButton>
                  }
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
