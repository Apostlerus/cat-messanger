import { usePhoto } from '@/shared/api'
import { Avatar } from '@/shared/ui'
import { chatName } from '../lib/name'
import { type ChatInfo } from '../model/types'

// Кружок собеседника: его аватарка, а без неё цвет от адреса и буквы от имени. Точка — его состояние, пока он
// на связи. У группы — кружок от неё самой. active — обвести: человек сейчас говорит; mail — конверт: пришло новое
export function ChatAvatar({ chat, size, active, mail }: { chat: ChatInfo; size?: number; active?: boolean; mail?: boolean }) {
  const peer = chat.group === null ? chat.peerProfile : null
  const photo = usePhoto(peer === null ? null : peer.avatar)
  return (
    <Avatar
      seed={chat.group !== null ? chat.group.key : chat.peer}
      name={chatName(chat)}
      size={size}
      active={active}
      photo={photo}
      state={peer !== null && peer.online ? peer.state : null}
      mail={mail}
    />
  )
}
