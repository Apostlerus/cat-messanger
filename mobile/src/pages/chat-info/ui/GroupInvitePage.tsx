import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { addressesOf, canWriteIn, GROUP_LIMIT, inviteToGroup, presentIn, type ChatInfo, type GroupInfo } from '@/entities/chat'
import { groupRights, HISTORY_WARNING } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { GroupCandidates } from '~/entities/chat'
import { useChat, useKot } from '~/entities/messenger'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Page, Row, Text } from '~/shared/ui'

// Позвать людей в группу, которая уже есть
export function GroupInvitePage({ navigation, route }: ScreenProps<'GroupInvite'>) {
  const chat = useChat(route.params.id)
  const { chats, profile } = useKot()
  const canWrite = chat !== null && canWriteIn(chat, profile !== null && profile.revoked !== null)
  // Звать может тот, кто ведёт группу, и его помощники. Права могли пропасть, пока экран открыт
  const managing = chat !== null && chat.group !== null && groupRights(chat.group, canWrite).managing
  return (
    <Page title={t('Позвать в группу')} onBack={navigation.goBack} testID="group-invite-page">
      {managing ? <Invite chat={chat} group={chat.group!} chats={chats} onDone={navigation.goBack} /> : <Text tone="muted">{t('Звать в эту группу вы не можете')}</Text>}
    </Page>
  )
}

function Invite({ chat, group, chats, onDone }: { chat: ChatInfo; group: GroupInfo; chats: ChatInfo[]; onDone: () => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const { busy, error, run } = useAction()
  const present = presentIn(group)
  const room = GROUP_LIMIT - present.length
  return (
    <>
      <Text tone="warning" testID="group-history-warning" style={s.warning}>
        {HISTORY_WARNING}
      </Text>
      <GroupCandidates chats={chats} present={present} room={room} picked={picked} onChange={setPicked} />
      {picked.length >= room && (
        <Text tone="muted" style={s.full}>
          {t('Больше мест нет')}
        </Text>
      )}
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="group-invite-submit" disabled={busy || picked.length === 0} onPress={() => run(() => inviteToGroup(chat.id, addressesOf(chats, picked)), onDone)}>
          {t('Позвать{count}', { count: picked.length > 0 ? ' (' + picked.length + ')' : '' })}
        </Button>
      </Row>
    </>
  )
}

const s = StyleSheet.create({
  warning: { marginVertical: 8 },
  full: { marginTop: 8 }
})
