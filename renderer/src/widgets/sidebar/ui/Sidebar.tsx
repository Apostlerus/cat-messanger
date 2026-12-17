import { useCallback, useState } from 'react'
import { UpdateNotice, type Update } from '@/features/apply-update'
import { ChatMenu, type ChatAction } from '@/features/chat-actions'
import { ChatSearchField, filterChats } from '@/features/search-chats'
import { FoundMessageRow, useMessageSearch } from '@/features/search-messages'
import { canCallIn, canWriteIn, CHAT_TABS, ChatRow, chatsInTab, tabUnread, twinFinder, type ChatInfo } from '@/entities/chat'
import { SilentDevicesNotice, type DeviceInfo } from '@/entities/device'
import { WaitingAccountNotice, type Profile } from '@/entities/viewer'
import { Bar, IconButton, ListHeading, LockIcon, MenuIcon, Tab, Tabs, Text } from '@/shared/ui'
import { useChatTab } from '../model/useChatTab'
import s from './Sidebar.module.css'

interface Props {
  profile: Profile | null
  chats: ChatInfo[]
  activeId: string | null
  // Свои устройства, которые давно молчат
  silent: DeviceInfo[]
  // Новая версия приложения
  update: Update
  // Это устройство отозвано и уже идёт звонок: от этого зависит, что можно из меню чата
  revoked: boolean
  calling: boolean
  onSelect: (id: string) => void
  // Пункт меню чата, который делает сам чат: открыть его и позвонить, показать сведения, спросить о выходе
  onChatAction: (id: string, action: ChatAction) => void
  // Открыть найденное сообщение: чат и место в его ленте
  onOpenMessage: (chatId: string, pos: number) => void
  onMenu: () => void
  onDevices: () => void
  // Заблокировать приложение; null — код-пароль не задан, и блокировать нечем
  onLock: (() => void) | null
}

// Левая колонка: кнопка меню, поиск, замок, вкладки «Все», «Личные», «Группы» и список чатов. Всё остальное
// (адрес, устройства, новый чат) — в меню. Поиск находит и чаты по названию, и сообщения в переписке, во всех
// чатах, какая бы вкладка ни была открыта: на время поиска вкладок нет, а список делится на «Чаты» и «Сообщения».
// Правая кнопка мыши на чате открывает его меню
export function Sidebar({ profile, chats, activeId, silent, update, revoked, calling, onSelect, onChatAction, onOpenMessage, onMenu, onDevices, onLock }: Props) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useChatTab()
  // Меню чата: какого и где открыто
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuChat = menu === null ? null : (chats.find((chat) => chat.id === menu.id) ?? null)
  // Найденное сообщение, которое открыли последним: «чат:место»
  const [opened, setOpened] = useState<string | null>(null)
  // Подключённое устройство ещё не получило личную базу: пустой список надо объяснить
  const waiting = profile !== null && !profile.accountReady
  const searching = query.trim() !== ''
  // Вкладки делят список, только пока не ищут
  const inTab = searching ? chats : chatsInTab(chats, tab)
  const shown = filterChats(inTab, query)
  const twin = twinFinder(chats)
  const search = useMessageSearch(query)
  const chatOf = (id: string) => chats.find((chat) => chat.id === id || chat.formerly.includes(id)) ?? null
  // Найденное в чатах, которые окно знает. Чат мог только что пропасть из списка
  const found = search.found === null ? [] : search.found.results.flatMap((one) => {
    const chat = chatOf(one.chatId)
    return chat === null ? [] : [{ one, chat }]
  })
  // Сообщения ещё ищутся, а чатов не нашлось: «Ничего не найдено» пока рано
  const nothing = searching && shown.length === 0 && (!search.active || (search.fresh && found.length === 0))

  return (
    <aside className={s.root}>
      <Bar height="bar" className={s.top}>
        <IconButton label="Меню" data-testid="menu-button" onClick={onMenu}>
          <MenuIcon />
        </IconButton>
        <ChatSearchField value={query} onChange={setQuery} />
        {onLock !== null && (
          <IconButton label="Заблокировать (Ctrl+L)" data-testid="lock-button" onClick={onLock}>
            <LockIcon />
          </IconButton>
        )}
      </Bar>

      <UpdateNotice update={update} />
      <SilentDevicesNotice silent={silent} onOpen={onDevices} />
      {waiting && <WaitingAccountNotice />}

      {chats.length > 0 && !searching && (
        <Tabs label="Какие чаты показать" data-testid="chat-tabs" data-tab={tab}>
          {CHAT_TABS.map(({ id, label }) => (
            <Tab
              key={id}
              label={label}
              count={tabUnread(chats, id)}
              selected={tab === id}
              data-testid="chat-tab"
              data-tab={id}
              title={id === 'all' ? undefined : 'Чатов с непрочитанным'}
              onClick={() => setTab(id)}
            />
          ))}
        </Tabs>
      )}

      <nav
        className={s.list}
        data-testid="chat-list"
        data-count={chats.length}
        data-shown={shown.length}
        data-found={search.found === null ? 'none' : search.found.total}
        data-found-for={search.found === null ? undefined : search.found.query}
      >
        {chats.length === 0 && !waiting && (
          <Text tone="muted" className={s.note} data-testid="chat-list-empty">
            Чатов пока нет. Новый чат и вход по приглашению — в меню слева вверху.
          </Text>
        )}
        {chats.length > 0 && !searching && inTab.length === 0 && (
          <Text tone="muted" className={s.note} data-testid="chat-tab-empty">
            {tab === 'groups' ? 'Групп пока нет. Новая группа — в меню слева вверху.' : 'Чатов на двоих пока нет. Новый чат — в меню слева вверху.'}
          </Text>
        )}
        {chats.length > 0 && nothing && (
          <Text tone="muted" className={s.note} data-testid="chat-search-empty">
            Ничего не найдено
          </Text>
        )}
        {/* Разделы нужны, только когда нашлось и то и другое: без сообщений список чатов выглядит как всегда */}
        {found.length > 0 && shown.length > 0 && <ListHeading data-testid="found-chats-heading">Чаты</ListHeading>}
        {shown.map((chat) => (
          <ChatRow
            key={chat.id}
            chat={chat}
            selected={chat.id === activeId}
            twin={twin(chat)}
            onSelect={onSelect}
            onMenu={(x, y) => setMenu({ id: chat.id, x, y })}
          />
        ))}
        {found.length > 0 && (
          <ListHeading data-testid="found-messages-heading">
            {search.found!.total > found.length ? 'Сообщения: последние ' + found.length + ' из ' + search.found!.total : 'Сообщения'}
          </ListHeading>
        )}
        {found.map(({ one, chat }) => (
          <FoundMessageRow
            key={one.chatId + ':' + one.pos}
            found={one}
            chat={chat}
            twin={twin(chat)}
            selected={chat.id === activeId && opened === one.chatId + ':' + one.pos}
            onOpen={() => {
              setOpened(one.chatId + ':' + one.pos)
              onOpenMessage(chat.id, one.pos)
            }}
          />
        ))}
        {search.error !== null && (
          <Text tone="muted" className={s.note} data-testid="found-error">
            Сообщения не найти: {search.error}
          </Text>
        )}
      </nav>

      {menu !== null && menuChat !== null && (
        <ChatMenu
          key={menu.id + ':' + menu.x + ':' + menu.y}
          chat={menuChat}
          x={menu.x}
          y={menu.y}
          canCall={canCallIn(menuChat, revoked, calling)}
          canWrite={canWriteIn(menuChat, revoked)}
          onAction={(action) => onChatAction(menuChat.id, action)}
          onClose={closeMenu}
        />
      )}
    </aside>
  )
}
