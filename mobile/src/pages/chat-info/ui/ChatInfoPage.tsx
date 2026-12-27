import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { canEraseIn, canWriteIn, chatKeyState, chatStatus, chatTitle, membersOf, personName, personOf, renameContact, type ChatInfo, type GroupInfo } from '@/entities/chat'
import { groupRights, heirText } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ChatAvatar } from '~/entities/chat'
import { useChat, useKot } from '~/entities/messenger'
import { ChangeKey } from '~/features/change-key'
import { EraseGroup, InvitedRow, LeaveGroup, MemberRow, RenameGroup, TakeOver } from '~/features/manage-group'
import { CopyButton } from '~/shared/clipboard'
import { type ScreenProps } from '~/shared/nav'
import { Button, Code, ErrorText, Field, Heading, Input, MenuRow, Page, Row, Text } from '~/shared/ui'

// Сведения о собеседнике или о группе. Тому, кто группу ведёт, и его помощникам — ещё и управление ею
export function ChatInfoPage({ navigation, route }: ScreenProps<'ChatInfo'>) {
  const chat = useChat(route.params.id)
  return (
    <Page title={chat !== null && chat.group !== null ? t('Группа') : t('Собеседник')} onBack={navigation.goBack} testID="chat-info">
      {chat === null ? (
        <Text tone="muted">{t('Этого чата здесь нет')}</Text>
      ) : chat.group === null ? (
        <Peer chat={chat} />
      ) : (
        // Вышли — назад, к чату или к списку. Удалили — к списку: чата больше нет
        <Group chat={chat} group={chat.group} onInvite={() => navigation.navigate('GroupInvite', { id: chat.id })} onLeft={navigation.goBack} onErased={navigation.popToTop} />
      )}
    </Page>
  )
}

function Head({ chat }: { chat: ChatInfo }) {
  return (
    <View style={s.head}>
      <ChatAvatar chat={chat} size={92} />
      <Text size="2xl" weight="bold" style={s.middle}>
        {chatTitle(chat)}
      </Text>
      <Text tone="muted" style={s.middle}>
        {chatStatus(chat)}
      </Text>
    </View>
  )
}

function Peer({ chat }: { chat: ChatInfo }) {
  const [name, setName] = useState(chat.contactName)
  const { busy, error, run } = useAction()
  const about = chat.peerProfile === null ? '' : chat.peerProfile.about
  return (
    <>
      <Head chat={chat} />
      {about !== '' && <Text style={s.middle}>{about}</Text>}
      {chat.peer !== null && (
        <>
          <Field label={t('Ваша подпись')} hint={chat.peerName === '' ? t('Подпись видите только вы') : t('Подпись видите только вы. Сам человек называет себя «{peerName}»', { peerName: chat.peerName })}>
            <Input testID="contact-name" value={name} maxLength={64} placeholder={chat.peerName || t('Как его подписать')} onChangeText={setName} />
          </Field>
          <Row>
            <Button testID="contact-save" disabled={busy || name.trim() === chat.contactName} onPress={() => run(() => renameContact(chat.peer!, name))}>
              {t('Сохранить')}
            </Button>
          </Row>
          <Heading>{t('Адрес')}</Heading>
          <Code testID="peer-address">{chat.peer}</Code>
          <Row>
            <CopyButton text={chat.peer} label={t('Скопировать')} />
          </Row>
          <Text size="s" tone="muted" style={s.hint}>
            {t('Имя ничего не доказывает: назваться можно как угодно. Отличает человека только адрес, сверяйте его.')}
          </Text>
        </>
      )}
      <Key chat={chat} />
      {error !== null && <ErrorText>{error}</ErrorText>}
    </>
  )
}

interface GroupProps {
  chat: ChatInfo
  group: GroupInfo
  onInvite: () => void
  onLeft: () => void
  onErased: () => void
}

function Group({ chat, group, onInvite, onLeft, onErased }: GroupProps) {
  const { profile } = useKot()
  // Можно ли писать в группу с этого устройства: кто не может писать, тот её и не ведёт
  const canWrite = canWriteIn(chat, profile !== null && profile.revoked !== null)
  const { managing, canLead, canRemove } = groupRights(group, canWrite)
  const members = membersOf(chat)
  const outdated = members.filter((one) => !one.ready)
  const heir = personOf(group.people, group.heir)
  return (
    <>
      <Head chat={chat} />
      {managing && <RenameGroup id={chat.id} title={group.title} />}
      {heir !== null && (
        <Text tone="warning" testID="group-heir" style={s.note}>
          {heirText(personName(heir))}
        </Text>
      )}
      {group.vacant && canWrite && <TakeOver id={chat.id} />}

      <Heading>{t('Участники')}</Heading>
      {managing && <MenuRow icon="AddPerson" label={t('Позвать людей')} testID="group-invite-open" onPress={onInvite} />}
      {members.map((person) => (
        <MemberRow key={person.address} id={chat.id} person={person} canLead={canLead(person)} canRemove={canRemove(person)} outdated={outdated} />
      ))}

      {managing && group.invites.length > 0 && (
        <>
          <Heading>{t('Приглашения')}</Heading>
          {group.invites.map((invite) => (
            <InvitedRow key={invite.address} id={chat.id} invite={invite} />
          ))}
        </>
      )}

      <Key chat={chat} />
      {(canWrite || canEraseIn(chat)) && <View style={s.gap} />}
      {canWrite && <LeaveGroup chat={chat} onLeft={onLeft} />}
      {canEraseIn(chat) && <EraseGroup chat={chat} onErased={onErased} />}
    </>
  )
}

// Ключ чата: когда менялся. У чата на двоих его можно сменить и вручную
function Key({ chat }: { chat: ChatInfo }) {
  const { profile } = useKot()
  return (
    <>
      <Heading>{chat.group === null ? t('Ключ чата') : t('Ключ группы')}</Heading>
      <Text size="s" tone="muted" testID="chat-key-state">
        {chatKeyState(chat)}
      </Text>
      {chat.group === null && <ChangeKey chat={chat} canChange={canWriteIn(chat, profile !== null && profile.revoked !== null)} />}
    </>
  )
}

const s = StyleSheet.create({
  head: { alignItems: 'center', gap: 6, paddingVertical: 16 },
  middle: { textAlign: 'center' },
  note: { marginVertical: 8 },
  hint: { marginTop: 8 },
  gap: { height: 16 }
})
