import { StyleSheet, View } from 'react-native'
import { memberLooks, memberStatus } from '@/widgets/call'
import { type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { callAgain, removeMember, type PhoneCall } from '~/entities/call'
import { Icon, IconButton, Text, useColors } from '~/shared/ui'
import { MemberAvatar } from './MemberAvatar'

// Кого показывает список. Пока звонят нам, в нём только остальные. Когда звонок окончен, он нужен в одном случае:
// никто не ответил
export function listedMembers({ call }: PhoneCall) {
  if (call === null || call.group === null || (call.stage === 'ended' && call.reason !== 'nobody')) return []
  const running = call.stage !== 'ended' && call.stage !== 'incoming'
  return call.group.members.filter(({ me, n }) => running || (!me && n !== 0))
}

// Люди группового звонка: имя, кто сейчас говорит, у кого выключен микрофон. Организатор видит и тех, кого в звонке
// нет, с причиной, и может позвать человека ещё раз или убрать
export function CallMembers({ state, chats }: { state: PhoneCall; chats: ChatInfo[] }) {
  const c = useColors()
  const { call, voices } = state
  const members = listedMembers(state)
  if (call === null || call.group === null || members.length === 0) return null
  const { host } = call.group
  const running = call.stage !== 'ended' && call.stage !== 'incoming'
  const lookOf = memberLooks(state, chats)
  return (
    <View testID="call-members">
      {members.map((member) => {
        const look = lookOf(member)
        const here = member.stage === 'active'
        const status = memberStatus(member, state)
        return (
          <View key={member.n} testID="call-member" style={s.member}>
            <MemberAvatar member={member} look={look} size={40} active={running && here && voices.speaking.includes(member.n)} />
            <View style={s.about}>
              <Text numberOfLines={1} tone={here ? 'normal' : 'muted'} testID="call-member-title">
                {look.title}
              </Text>
              {status !== '' && (
                <Text size="s" tone="muted" numberOfLines={1} testID="call-member-status">
                  {status}
                </Text>
              )}
            </View>
            {running && here && voices.muted.includes(member.n) && <Icon name="MicOff" color={c.textMuted} size={20} />}
            {host && running && !member.me && member.stage === 'ended' && member.reason !== 'outdated' && (member.address ?? member.chatId) !== null && (
              <IconButton name="Phone" label={t('Позвать ещё раз')} testID="call-member-again" onPress={() => void callAgain(member.n)} />
            )}
            {host && running && !member.me && (
              <IconButton
                name="Close"
                label={here ? t('Убрать из звонка') : member.stage === 'ended' ? t('Убрать из списка') : t('Не звать')}
                testID="call-member-remove"
                onPress={() => void removeMember(member.n)}
              />
            )}
          </View>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  about: { flex: 1 }
})
