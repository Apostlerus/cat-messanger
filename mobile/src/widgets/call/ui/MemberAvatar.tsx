import { View } from 'react-native'
import { type MemberLook } from '@/widgets/call'
import { type CallMember } from '@/entities/call'
import { ChatAvatar, PersonAvatar } from '~/entities/chat'
import { useKot } from '~/entities/messenger'
import { OwnAvatar } from '~/entities/viewer'
import { Avatar, useColors } from '~/shared/ui'

interface Props {
  member: CallMember
  look: MemberLook
  size: number
  // Говорит: кружок обведён
  active: boolean
}

// Кружок участника: свой, человека из группы, собеседника из своих чатов или незнакомого
export function MemberAvatar({ member, look, size, active }: Props) {
  const c = useColors()
  const { profile } = useKot()
  return (
    <View style={{ padding: 2, borderWidth: 2, borderRadius: size, borderColor: active ? c.successFill : 'transparent' }}>
      {member.me ? (
        <OwnAvatar profile={profile} size={size} />
      ) : look.person !== null ? (
        <PersonAvatar person={look.person} size={size} />
      ) : look.chat !== null ? (
        <ChatAvatar chat={look.chat} size={size} />
      ) : (
        <Avatar seed={member.address} name={member.name} size={size} />
      )}
    </View>
  )
}
