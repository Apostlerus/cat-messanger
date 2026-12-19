import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { changeChatKey, chatKeyState, chatStatus, chatTitle, membersOf, personName, personPresence, renameContact, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { ChatAvatar, PersonAvatar } from '~/entities/chat'
import { useChat } from '~/entities/messenger'
import { CopyButton } from '~/shared/clipboard'
import { type ScreenProps } from '~/shared/nav'
import { Button, Code, ErrorText, Field, Heading, Input, Page, Row, Text } from '~/shared/ui'

// Сведения о собеседнике или о группе. Вести группу с телефона пока нельзя: это делают на компьютере
export function ChatInfoPage({ navigation, route }: ScreenProps<'ChatInfo'>) {
  const chat = useChat(route.params.id)
  return (
    <Page title={chat !== null && chat.group !== null ? 'Группа' : 'Собеседник'} onBack={navigation.goBack} testID="chat-info">
      {chat === null ? <Text tone="muted">Этого чата здесь нет</Text> : chat.group === null ? <Peer chat={chat} /> : <Group chat={chat} />}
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
          <Field label="Ваша подпись" hint={chat.peerName === '' ? 'Подпись видите только вы' : 'Подпись видите только вы. Сам человек называет себя «' + chat.peerName + '»'}>
            <Input testID="contact-name" value={name} maxLength={64} placeholder={chat.peerName || 'Как его подписать'} onChangeText={setName} />
          </Field>
          <Row>
            <Button testID="contact-save" disabled={busy || name.trim() === chat.contactName} onPress={() => run(() => renameContact(chat.peer!, name))}>
              Сохранить
            </Button>
          </Row>
          <Heading>Адрес</Heading>
          <Code testID="peer-address">{chat.peer}</Code>
          <Row>
            <CopyButton text={chat.peer} label="Скопировать" />
          </Row>
        </>
      )}
      <Key chat={chat} />
      {error !== null && <ErrorText>{error}</ErrorText>}
    </>
  )
}

function Group({ chat }: { chat: ChatInfo }) {
  return (
    <>
      <Head chat={chat} />
      <Heading>Участники</Heading>
      {membersOf(chat).map((person) => (
        <View key={person.address} testID="member" style={s.member}>
          <PersonAvatar person={person} size={44} />
          <View style={s.fill}>
            <Text weight="medium" numberOfLines={1}>
              {person.me ? 'Вы' : personName(person)}
            </Text>
            <Text size="s" tone="muted" numberOfLines={1}>
              {person.admin ? 'ведёт группу' : person.helper ? 'помогает вести' : (personPresence(person) ?? 'в группе')}
            </Text>
          </View>
        </View>
      ))}
      <Key chat={chat} />
    </>
  )
}

// Ключ чата: когда менялся. У чата на двоих его можно сменить и вручную
function Key({ chat }: { chat: ChatInfo }) {
  const { busy, error, run } = useAction()
  return (
    <>
      <Heading>Ключ чата</Heading>
      <Text size="s" tone="muted">
        {chatKeyState(chat)}
      </Text>
      {chat.group === null && chat.state === 'ready' && chat.peerJoined && !chat.moving && (
        <Row>
          <Button variant="soft" disabled={busy} onPress={() => run(() => changeChatKey(chat.id))}>
            Сменить ключ
          </Button>
        </Row>
      )}
      {error !== null && <ErrorText>{error}</ErrorText>}
    </>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  head: { alignItems: 'center', gap: 6, paddingVertical: 16 },
  middle: { textAlign: 'center' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }
})
