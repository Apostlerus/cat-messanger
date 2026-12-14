import { Avatar } from '@/shared/ui'
import { chatName } from '../lib/name'
import { type ChatInfo } from '../model/types'

// Кружок собеседника: цвет от адреса, буквы от имени, а без имени — от адреса. У группы — от неё самой.
// active — обвести: человек сейчас говорит
export function ChatAvatar({ chat, size, active }: { chat: ChatInfo; size?: number; active?: boolean }) {
  return <Avatar seed={chat.group !== null ? chat.group.key : chat.peer} name={chatName(chat)} size={size} active={active} />
}
