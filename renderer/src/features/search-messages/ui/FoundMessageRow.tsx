import { type ReactNode } from 'react'
import { ChatAvatar, ChatListTitle, isSaved, personName, personOf, type ChatInfo } from '@/entities/chat'
import { type FoundMessage } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatWhen } from '@/shared/lib'
import { ListItem, ListItemAccent, ListItemMark } from '@/shared/ui'

interface Props {
  found: FoundMessage
  // Чат, в котором оно найдено
  chat: ChatInfo
  // У чата есть тёзка в списке: рядом с именем дописывается адрес
  twin: boolean
  // Это сообщение сейчас открыто
  selected: boolean
  onOpen: () => void
}

// Отрывок с выделенными местами найденного
function marked(text: string, marks: [number, number][]): ReactNode[] {
  const parts: ReactNode[] = []
  let at = 0
  for (const [start, end] of marks) {
    if (start > at) parts.push(text.slice(at, start))
    parts.push(
      <ListItemMark key={start} data-testid="found-mark">
        {text.slice(start, end)}
      </ListItemMark>
    )
    at = end
  }
  if (at < text.length) parts.push(text.slice(at))
  return parts
}

// Найденное сообщение в списке слева: чат, когда, кто написал и отрывок с выделенным найденным
export function FoundMessageRow({ found, chat, twin, selected, onOpen }: Props) {
  const person = chat.group === null || found.author === null ? null : personOf(chat.group.people, found.author)
  const author = isSaved(chat) ? null : found.mine ? t('Вы') : person === null ? null : personName(person)
  return (
    <ListItem
      selected={selected}
      data-testid="found-message"
      data-chat-id={chat.id}
      data-pos={found.pos}
      leading={<ChatAvatar chat={chat} />}
      title={<ChatListTitle chat={chat} twin={twin} testId="found-title" />}
      aside={formatWhen(found.at)}
      subtitle={
        <span data-testid="found-text">
          {author !== null && <ListItemAccent data-testid="found-author">{author}: </ListItemAccent>}
          {found.image && '🖼️ '}
          <span data-testid="found-snippet">{marked(found.text, found.marks)}</span>
        </span>
      }
      onClick={onOpen}
    />
  )
}
