import { shortAddress } from '@/shared/lib'
import { Counter, ListItem, ListItemAccent, ListItemNote } from '@/shared/ui'
import { chatTitle } from '../lib/name'
import { chatPreview, chatWhen, unreadLabel } from '../lib/summary'
import { type ChatInfo } from '../model/types'
import { ChatAvatar } from './ChatAvatar'

interface Props {
  chat: ChatInfo
  selected: boolean
  // У чата есть тёзка в списке: рядом с именем дописывается адрес
  twin: boolean
  onSelect: (id: string) => void
}

// Чат в списке: кружок, название со временем и последнее сообщение с числом непрочитанных
export function ChatRow({ chat, selected, twin, onSelect }: Props) {
  const line = chatPreview(chat)
  const title = chatTitle(chat)
  return (
    <ListItem
      selected={selected}
      hint={chat.peer ?? ''}
      data-testid="chat-item"
      data-chat-id={chat.id}
      data-state={chat.state}
      data-peer={chat.peer ?? ''}
      data-title={title}
      data-unread={chat.unread}
      onClick={() => onSelect(chat.id)}
      leading={<ChatAvatar chat={chat} />}
      title={
        <span data-testid="chat-item-title">
          {title}
          {chat.peer !== null && twin && <ListItemNote data-testid="chat-twin"> · {shortAddress(chat.peer)}</ListItemNote>}
        </span>
      }
      aside={chatWhen(chat)}
      subtitle={
        <span data-testid="chat-preview">
          {line.mine && <ListItemAccent>Вы: </ListItemAccent>}
          {line.text}
        </span>
      }
      trailing={
        chat.unread > 0 && (
          <Counter data-testid="chat-unread" title="Непрочитанные сообщения">
            {unreadLabel(chat.unread)}
          </Counter>
        )
      }
    />
  )
}
