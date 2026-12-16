import { type CallMember } from '@/entities/call'
import { ChatAvatar, PersonAvatar } from '@/entities/chat'
import { Avatar } from '@/shared/ui'
import { type MemberLook } from '../lib/member'

interface Props {
  member: CallMember
  look: MemberLook
  size: number
  // Человек сейчас говорит: кружок обведён
  active: boolean
}

// Кружок участника группового звонка: как в группе, как в своём списке чатов или по имени, которое он дал себе сам
export function MemberAvatar({ member, look, size, active }: Props) {
  const { chat, person, title } = look
  if (person !== null) return <PersonAvatar person={person} size={size} active={active} />
  if (chat !== null) return <ChatAvatar chat={chat} size={size} active={active} />
  return <Avatar seed={member.name} name={member.name || title} size={size} active={active} />
}
