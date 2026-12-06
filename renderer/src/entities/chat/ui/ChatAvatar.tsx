import { Avatar } from '@/shared/ui'
import { chatName } from '../lib/name'
import { type ChatInfo } from '../model/types'

// Кружок собеседника: цвет от адреса, буквы от имени, а без имени — от адреса
export function ChatAvatar({ chat, size }: { chat: ChatInfo; size?: number }) {
  return <Avatar seed={chat.peer} name={chatName(chat)} size={size} />
}
