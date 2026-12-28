import { useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { filterChats } from '@/features/search-chats'
import { foundAuthor, foundTitle, useMessageSearch } from '@/features/search-messages'
import { canWriteIn, chatsInTab, chatTitle, isSaved, SAVED_HINT, SAVED_TITLE, tabRow, tabUnread, twinFinder, type ChatInfo } from '@/entities/chat'
import { fetchLock, lockNow } from '@/entities/identity'
import { openSaved, type FoundMessage } from '@/entities/message'
import { formatWhen } from '@/shared/lib'
import { useChatTab } from '@/widgets/sidebar'
import { t } from '@/shared/lang'
import { UpdateNotice } from '~/features/apply-update'
import { GatherSheet } from '~/features/call'
import { TabMenu } from '~/features/chat-tabs'
import { Hat, Midnight } from '~/features/new-year'
import { ReminderNotice } from '~/features/saved-notes'
import { OnlineNotice } from '~/features/stay-online'
import { GuestsNotice } from '~/features/welcome-guests'
import { gatherTalk, useCall } from '~/entities/call'
import { ChatAvatar, ChatRow } from '~/entities/chat'
import { SilentDevicesNotice } from '~/entities/device'
import { useKot } from '~/entities/messenger'
import { OwnAvatar } from '~/entities/viewer'
import { useBack, type ScreenProps } from '~/shared/nav'
import { Avatar, BAR_GROWTH, Counter, ErrorText, Header, IconButton, Input, Mark, MenuRow, Notice, Sheet, Text, useColors } from '~/shared/ui'
import { ChatMenu } from './ChatMenu'

// Список чатов: поиск, вкладки и сами чаты. Поиск находит и чаты, и сообщения во всех чатах, поэтому вкладок при нём
// нет. Нет и полос с просьбами: с открытой клавиатурой они заняли бы место найденного
export function ChatsPage({ navigation, route }: ScreenProps<'Chats'>) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { profile, chats, tabs, peers, devices, fatal } = useKot()
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useChatTab()
  const [menu, setMenu] = useState<string | null>(null)
  const [tabMenu, setTabMenu] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [gathering, setGathering] = useState(false)
  const { calling } = useCall()
  const [error, setError] = useState<string | null>(null)

  // Запереть Kot можно, только когда задан код-пароль. Задают его в настройках, поэтому по возвращении смотрим снова
  const [lockable, setLockable] = useState(false)
  useEffect(() => {
    const read = () => void fetchLock().then((lock) => setLockable(lock.enabled), () => {})
    read()
    return navigation.addListener('focus', read)
  }, [navigation])

  // Завели новую вкладку: открываем её. Сама она придёт от ядра чуть позже
  const made = route.params?.tab
  useEffect(() => {
    if (made === undefined) return
    setTab(made)
    navigation.setParams({ tab: undefined })
  }, [made])

  const row = tabRow(tabs)
  const current = row.find((entry) => entry.id === tab) ?? row[0]
  const tabMenuEntry = tabMenu === null ? null : (row.find((entry) => entry.id === tabMenu) ?? null)
  const editTab = (id: string | null) => navigation.navigate('Tab', { id })
  const asked = searching ? query : ''
  const shown = searching ? filterChats(chats, asked) : chatsInTab(chats, current)
  const search = useMessageSearch(asked)
  const found = (search.found === null ? [] : search.found.results).flatMap((one) => {
    const chat = chats.find((chat) => chat.id === one.chatId || chat.formerly.includes(one.chatId))
    return chat === undefined ? [] : [{ one, chat }]
  })
  const twin = twinFinder(chats)
  const quiet = profile !== null && profile.state === 'dnd'
  const waiting = profile !== null && !profile.accountReady
  const revoked = profile !== null && profile.revoked !== null
  const menuChat = menu === null ? null : (chats.find((chat) => chat.id === menu) ?? null)

  // Просьба пришла, а список пролистан вниз: он возвращается к началу, иначе её не заметят
  const list = useRef<FlatList<ChatInfo>>(null)
  const noticesHeight = useRef(0)
  const onNotices = ({ nativeEvent }: LayoutChangeEvent) => {
    const { height } = nativeEvent.layout
    if (height > noticesHeight.current + 1) list.current?.scrollToOffset({ offset: 0 })
    noticesHeight.current = height
  }

  const open = useCallback((chat: ChatInfo) => navigation.navigate('Chat', { id: chat.id }), [navigation])
  const hold = useCallback((chat: ChatInfo) => setMenu(chat.id), [])
  const stopSearch = () => {
    setSearching(false)
    setQuery('')
  }
  useBack(searching, stopSearch)
  const saved = () => void openSaved().then(({ id }) => navigation.navigate('Chat', { id }), (err: Error) => setError(err.message))
  const go = (screen: 'NewChat' | 'NewGroup' | 'JoinChat' | 'InviteToKot') => () => {
    setAdding(false)
    navigation.navigate(screen)
  }

  return (
    <View testID="chats" style={[s.fill, { backgroundColor: c.bg }]}>
      {searching ? (
        <Header left={<IconButton name="Back" label={t('Закрыть поиск')} color={c.text} onPress={stopSearch} />} middle={<Input autoFocus testID="search" style={s.fill} placeholder={t('Чаты и сообщения')} value={query} onChangeText={setQuery} />}>
          <View style={{ width: 8 }} />
        </Header>
      ) : (
        <Header
          left={
            <Pressable testID="me-button" accessibilityRole="button" accessibilityLabel={t('Профиль')} android_ripple={{ color: c.shadow, borderless: true, radius: 24 }} style={s.me} onPress={() => navigation.navigate('Profile')}>
              <OwnAvatar profile={profile} size={36} />
            </Pressable>
          }
          middle={
            <View style={s.name}>
              <View style={s.title}>
                <Text size="2xl" weight="bold" numberOfLines={1} maxFontSizeMultiplier={BAR_GROWTH}>
                  Kot
                </Text>
                <Hat />
              </View>
              <Text size="2xs" tone="muted" numberOfLines={2} maxFontSizeMultiplier={BAR_GROWTH} testID="peers">
                {peers > 0 ? t('на связи: {peers}', { peers }) : t('никого на связи')}
              </Text>
            </View>
          }
        >
          <IconButton name="Search" label={t('Поиск')} testID="search-button" onPress={() => setSearching(true)} />
          {lockable && <IconButton name="Lock" label={t('Заблокировать')} testID="lock-button" onPress={() => void lockNow().catch((err: Error) => setError(err.message))} />}
          <IconButton name="Gear" label={t('Настройки')} testID="settings-button" onPress={() => navigation.navigate('Settings')} />
        </Header>
      )}

      {!searching && <ReminderNotice />}
      {fatal !== null && <ErrorText style={s.error}>{fatal}</ErrorText>}
      {error !== null && <ErrorText style={s.error}>{error}</ErrorText>}

      {!searching && row.length > 1 && (
        <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
            {row.map((entry) => {
              const fresh = tabUnread(chats, entry)
              const chosen = entry.id === current.id
              return (
                <Pressable key={entry.id} testID="tab" accessibilityRole="tab" accessibilityState={{ selected: chosen }} onPress={() => setTab(entry.id)} onLongPress={() => setTabMenu(entry.id)} style={[s.tab, chosen && { borderColor: c.accent }]}>
                  <Text size="s" weight="medium" tone={chosen ? 'accent' : 'muted'}>
                    {entry.label}
                  </Text>
                  {fresh > 0 && <Counter quiet={quiet}>{String(fresh)}</Counter>}
                </Pressable>
              )
            })}
            <IconButton size={46} name="Tabs" label={t('Настроить вкладки')} testID="tabs-button" onPress={() => navigation.navigate('Tabs')} />
          </ScrollView>
        </View>
      )}

      <View style={s.fill}>
        <Midnight />
        <FlatList
          ref={list}
          data={shown}
          keyExtractor={(chat) => chat.id}
          keyboardShouldPersistTaps="handled"
          // Листают найденное — клавиатура уступает ему место
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}
          renderItem={({ item }) => <ChatRow chat={item} twin={twin(item)} quiet={quiet} onPress={open} onLongPress={hold} />}
          // Просьбы листаются вместе с чатами: при крупном шрифте или когда телефон на боку, полоса над списком заняла бы
          // весь экран, и до чатов было бы не добраться
          ListHeaderComponent={
            searching ? undefined : (
              <>
                <View onLayout={onNotices}>
                  {revoked && (
                    <Notice>
                      <Text>{t('Это устройство отозвано: писать с него нельзя, а новые сообщения сюда не приходят.')}</Text>
                    </Notice>
                  )}
                  {waiting && chats.length === 0 && (
                    <Notice tone="accent" testID="waiting-account">
                      <Text weight="bold">{t('Ждём ваши чаты')}</Text>
                      <Text size="s" tone="muted">
                        {t('Они придут с другого вашего устройства. Оставьте его включённым, пока список не появится.')}
                      </Text>
                    </Notice>
                  )}
                  {!revoked && <SilentDevicesNotice devices={devices} onOpen={() => navigation.navigate('Devices')} />}
                  {!revoked && <GuestsNotice />}
                  <UpdateNotice />
                  {!revoked && <OnlineNotice />}
                </View>
                {current.id === 'all' && tabs !== null && !waiting && !revoked && !chats.some(isSaved) && (
                  <Pressable accessibilityRole="button" android_ripple={{ color: c.shadow }} style={s.saved} onPress={saved}>
                    <Avatar seed={null} name={SAVED_TITLE} size={54} icon="Bookmark" />
                    <View style={s.fill}>
                      <Text weight="medium">{SAVED_TITLE}</Text>
                      <Text size="s" tone="muted">
                        {SAVED_HINT}
                      </Text>
                    </View>
                  </Pressable>
                )}
              </>
            )
          }
          ListEmptyComponent={
            asked.trim() === '' ? (
              waiting ? undefined : (
                <Text tone="muted" style={s.empty}>
                  {chats.length === 0
                    ? t('Чатов пока нет. Нажмите «+»: там можно пригласить человека в Kot или войти по его приглашению.')
                    : current.custom === null
                      ? t('В этой вкладке пока нет чатов.')
                      : current.custom.unread
                        ? t('Здесь всё прочитано.')
                        : t('Во вкладке пока нет чатов. Добавить: подержите чат и нажмите «Во вкладку…» или подержите саму вкладку и нажмите «Изменить вкладку…».')}
                </Text>
              )
            ) : !search.active || (search.fresh && found.length === 0 && search.error === null) ? (
              <Text tone="muted" style={s.empty}>
                {t('Ничего не найдено')}
              </Text>
            ) : undefined
          }
          ListFooterComponent={
            search.error !== null ? (
              <Text tone="muted" style={s.empty} testID="found-error">
                {t('Сообщения не найти: {error}', { error: search.error })}
              </Text>
            ) : found.length === 0 ? undefined : (
              <View>
                <Text size="s" tone="muted" style={s.found} testID="found-title">
                  {foundTitle(found.length, search.found!.total)}
                </Text>
                {found.map(({ one, chat }) => (
                  <FoundRow key={one.chatId + ':' + one.pos} one={one} chat={chat} onOpen={() => navigation.navigate('Chat', { id: chat.id, pos: one.pos })} />
                ))}
              </View>
            )
          }
        />
      </View>

      {!searching && !revoked && (
        <View style={[s.plus, { bottom: insets.bottom + 18 }]}>
          <IconButton filled size={58} name="Plus" label={t('Новый чат')} testID="add-button" onPress={() => setAdding(true)} />
        </View>
      )}
      {adding && (
        <Sheet onClose={() => setAdding(false)} testID="add-menu">
          <MenuRow icon="NewChat" label={t('Новый чат')} note={t('По адресу собеседника')} testID="new-chat-button" onPress={go('NewChat')} />
          <MenuRow icon="Group" label={t('Новая группа')} note={t('Название и кого позвать из своих чатов')} testID="new-group-button" onPress={go('NewGroup')} />
          <MenuRow icon="Invite" label={t('Войти по приглашению')} note={t('Вам прислали строку, сообщение или QR-код')} testID="join-button" onPress={go('JoinChat')} />
          <MenuRow icon="AddPerson" label={t('Пригласить в Kot')} note={t('Одно приглашение, хоть сразу нескольким людям')} testID="invite-button" onPress={go('InviteToKot')} />
          <MenuRow
            icon="Phone"
            label={t('Групповой звонок')}
            note={calling ? t('Сначала закончите разговор') : t('Собрать людей из своих чатов')}
            disabled={calling}
            testID="gather-button"
            onPress={() => {
              setAdding(false)
              setGathering(true)
            }}
          />
        </Sheet>
      )}
      {gathering && <GatherSheet chats={chats} present={[]} adding={false} onGather={gatherTalk} onClose={() => setGathering(false)} />}
      {menuChat !== null && (
        <ChatMenu
          chat={menuChat}
          canWrite={canWriteIn(menuChat, revoked)}
          tab={searching ? null : current.custom}
          layout={tabs}
          onInfo={() => navigation.navigate('ChatInfo', { id: menuChat.id })}
          onNewTab={(key) => navigation.navigate('Tab', { id: null, chat: key })}
          onClose={() => setMenu(null)}
        />
      )}
      {tabMenuEntry !== null && tabs !== null && <TabMenu entry={tabMenuEntry} layout={tabs} onEdit={editTab} onList={() => navigation.navigate('Tabs')} onClose={() => setTabMenu(null)} />}
    </View>
  )
}

// Найденное сообщение: чат, время, кто написал и место с набранными словами
function FoundRow({ one, chat, onOpen }: { one: FoundMessage; chat: ChatInfo; onOpen: () => void }) {
  const c = useColors()
  const author = foundAuthor(one, chat)
  const pieces: { text: string; marked: boolean }[] = []
  let at = 0
  for (const [from, to] of one.marks) {
    if (from > at) pieces.push({ text: one.text.slice(at, from), marked: false })
    pieces.push({ text: one.text.slice(from, to), marked: true })
    at = to
  }
  pieces.push({ text: one.text.slice(at), marked: false })
  return (
    <Pressable testID="found-message" accessibilityRole="button" android_ripple={{ color: c.shadow }} style={s.saved} onPress={onOpen}>
      <ChatAvatar chat={chat} size={44} />
      <View style={s.fill}>
        <View style={s.line}>
          <Text weight="medium" numberOfLines={1} style={s.fill}>
            {chatTitle(chat)}
          </Text>
          <Text size="xs" tone="muted">
            {formatWhen(one.at)}
          </Text>
        </View>
        <Text size="s" tone="muted" numberOfLines={2} testID="found-text">
          {author !== null && (
            <Text size="s" tone="accent">
              {author + ': '}
            </Text>
          )}
          {one.image && '🖼️ '}
          {pieces.map((piece, i) => (
            <Text key={i} size="s" tone={piece.marked ? 'normal' : 'muted'}>
              {piece.marked ? <Mark>{piece.text}</Mark> : piece.text}
            </Text>
          ))}
        </Text>
      </View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  me: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, marginLeft: 8 },
  title: { alignSelf: 'flex-start' },
  error: { padding: 12 },
  tabs: { paddingHorizontal: 10 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 46, paddingHorizontal: 12, borderBottomWidth: 3, borderColor: 'transparent' },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  empty: { padding: 32, textAlign: 'center' },
  found: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4 },
  plus: { position: 'absolute', right: 18, borderRadius: 29, elevation: 5 }
})
