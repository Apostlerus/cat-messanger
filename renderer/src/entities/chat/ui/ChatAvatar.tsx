import { usePhoto } from '@/shared/api'
import { Avatar, BookmarkIcon } from '@/shared/ui'
import { chatName } from '../lib/name'
import { isSaved } from '../lib/saved'
import { type ChatInfo } from '../model/types'

// Кружок собеседника: его аватарка, а без неё цвет от адреса и буквы от имени. Точка — его состояние, пока он
// на связи. У группы — кружок от неё самой, у «Сохранённых» — закладка. active — обвести: человек сейчас говорит; mail — конверт: пришло новое
export function ChatAvatar({ chat, size, active, mail }: { chat: ChatInfo; size?: number; active?: boolean; mail?: boolean }) {
  const peer = chat.group === null ? chat.peerProfile : null
  const photo = usePhoto(peer === null ? null : peer.avatar)
  if (isSaved(chat)) return <Avatar seed={null} name={chatName(chat)} size={size} active={active} icon={<BookmarkIcon size={Math.round((size ?? 48) / 2)} />} />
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
