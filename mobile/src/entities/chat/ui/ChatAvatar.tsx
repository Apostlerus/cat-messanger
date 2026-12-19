import { chatName, isSaved, type ChatInfo, type Person } from '@/entities/chat'
import { usePhoto } from '@/shared/api'
import { Avatar } from '~/shared/ui'

// Кружок чата: аватарка собеседника и точка его состояния; у группы — её цвет, у «Сохранённых» — закладка
export function ChatAvatar({ chat, size }: { chat: ChatInfo; size?: number }) {
  const peer = chat.group === null ? chat.peerProfile : null
  const photo = usePhoto(peer === null ? null : peer.avatar)
  if (isSaved(chat)) return <Avatar seed={null} name={chatName(chat)} size={size} icon="Bookmark" />
  return <Avatar seed={chat.group !== null ? chat.group.key : chat.peer} name={chatName(chat)} size={size} photo={photo} state={peer !== null && peer.online ? peer.state : null} />
}

// Кружок человека: участник группы или автор сообщения
export function PersonAvatar({ person, size }: { person: Person; size?: number }) {
  const photo = usePhoto(person.avatar)
  return <Avatar seed={person.address} name={person.contactName || person.name} size={size} photo={photo} state={person.online === true ? (person.presence ?? null) : null} />
}
