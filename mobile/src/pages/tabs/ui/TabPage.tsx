import { useState } from 'react'
import { StyleSheet } from 'react-native'
import { chatTitle, inTabByFlag, MAX_TAB_NAME, saveTab, twinFinder, type ChatInfo, type CustomTab } from '@/entities/chat'
import { t } from '@/shared/lang'
import { shortAddress, useAction } from '@/shared/lib'
import { RemoveTab } from '~/features/chat-tabs'
import { ChatAvatar } from '~/entities/chat'
import { useKot } from '~/entities/messenger'
import { type ScreenProps } from '~/shared/nav'
import { Button, CheckRow, ErrorText, Field, Heading, Input, MenuRow, Page, SwitchRow, Text } from '~/shared/ui'

// Своя вкладка: имя, что в ней само и чаты, отмеченные вручную. Дойдёт до всех своих устройств
export function TabPage({ navigation, route }: ScreenProps<'Tab'>) {
  const { id, chat } = route.params
  const { chats, tabs } = useKot()
  // Правят то, что было, когда экран открыли: на другом устройстве вкладку могли тем временем изменить или удалить
  const [tab] = useState<CustomTab | null>(() => (id === null || tabs === null ? null : (tabs.tabs.find((one) => one.id === id) ?? null)))
  // Созданную сразу показываем: ради неё и начинали
  const done = (saved: string) => (id === null ? navigation.popTo('Chats', { tab: saved }) : navigation.goBack())
  return <Editor chats={chats} tab={tab} first={chat} onSaved={done} onRemoved={navigation.goBack} onBack={navigation.goBack} />
}

interface EditorProps {
  chats: ChatInfo[]
  // null — новая
  tab: CustomTab | null
  // Для какого чата заводят новую: он в ней уже отмечен
  first?: string
  onSaved: (id: string) => void
  onRemoved: () => void
  onBack: () => void
}

function Editor({ chats, tab, first, onSaved, onRemoved, onBack }: EditorProps) {
  const [name, setName] = useState(tab === null ? '' : tab.name)
  const [personal, setPersonal] = useState(tab !== null && tab.personal)
  const [groups, setGroups] = useState(tab !== null && tab.groups)
  const [unread, setUnread] = useState(tab !== null && tab.unread)
  const [picked, setPicked] = useState<string[]>(tab !== null ? tab.chats : first === undefined ? [] : [first])
  const [removing, setRemoving] = useState(false)
  const { busy, error, run } = useAction()
  const twin = twinFinder(chats)
  const save = (
    <>
      {error !== null && <ErrorText testID="tab-error">{error}</ErrorText>}
      <Button block testID="tab-save" disabled={busy || name.trim() === ''} onPress={() => run(() => saveTab({ id: tab === null ? null : tab.id, name, chats: picked, personal, groups, unread }), onSaved)}>
        {tab === null ? t('Создать вкладку') : t('Сохранить')}
      </Button>
    </>
  )
  return (
    <Page title={tab === null ? t('Новая вкладка') : t('Вкладка «{name}»', { name: tab.name })} onBack={onBack} footer={save} testID="tab-page">
      <Field label={t('Название')} hint={t('Вкладка появится на всех ваших устройствах. Собеседники её не видят.')}>
        <Input testID="tab-name" value={name} maxLength={MAX_TAB_NAME} placeholder={t('Например, Работа')} onChangeText={setName} />
      </Field>
      <Heading>{t('Что во вкладке')}</Heading>
      <SwitchRow label={t('Все чаты на двоих')} value={personal} testID="tab-personal" onChange={setPersonal} />
      <SwitchRow label={t('Все группы')} value={groups} testID="tab-groups" onChange={setGroups} />
      <SwitchRow label={t('Только непрочитанные')} note={t('Чат пропадает из вкладки, когда в нём всё прочитано')} value={unread} testID="tab-unread" onChange={setUnread} />
      <Heading>{t('И эти чаты')}</Heading>
      {picked.length === 0 && !personal && !groups && !unread && (
        <Text size="s" tone="muted" testID="tab-nothing" style={s.words}>
          {t('Ничего не выбрано — вкладка будет пустой. Чаты можно добавить потом.')}
        </Text>
      )}
      {chats.map((chat) => {
        const { key } = chat
        // Чат уже во вкладке галочкой: отмечать его ещё и вручную незачем
        const byFlag = inTabByFlag(chat, { personal, groups })
        return (
          <CheckRow
            key={chat.id}
            testID="tab-chat"
            leading={<ChatAvatar chat={chat} size={40} />}
            label={chatTitle(chat)}
            hint={key === null ? t('Собеседник ещё не вошёл в чат') : byFlag ? t('Уже во вкладке галочкой') : twin(chat) && chat.peer !== null ? shortAddress(chat.peer) : undefined}
            checked={key !== null && (byFlag || picked.includes(key))}
            disabled={key === null || byFlag}
            onChange={(on) => key !== null && setPicked((now) => (on ? [...now, key] : now.filter((one) => one !== key)))}
          />
        )
      })}
      {tab !== null && <MenuRow icon="Trash" tone="danger" label={t('Удалить вкладку…')} testID="tab-remove" onPress={() => setRemoving(true)} />}
      {removing && tab !== null && <RemoveTab tab={tab} onRemoved={onRemoved} onClose={() => setRemoving(false)} />}
    </Page>
  )
}

const s = StyleSheet.create({
  words: { marginBottom: 6 }
})
