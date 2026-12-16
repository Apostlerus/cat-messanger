import { useState } from 'react'
import { UpdateNotice, type Update } from '@/features/apply-update'
import { ChatSearchField, filterChats } from '@/features/search-chats'
import { FoundMessageRow, useMessageSearch } from '@/features/search-messages'
import { ChatRow, twinFinder, type ChatInfo } from '@/entities/chat'
import { SilentDevicesNotice, type DeviceInfo } from '@/entities/device'
import { WaitingAccountNotice, type Profile } from '@/entities/viewer'
import { Bar, IconButton, ListHeading, LockIcon, MenuIcon, Text } from '@/shared/ui'
import s from './Sidebar.module.css'

interface Props {
  profile: Profile | null
  chats: ChatInfo[]
  activeId: string | null
  // Свои устройства, которые давно молчат
  silent: DeviceInfo[]
  // Новая версия приложения
  update: Update
  onSelect: (id: string) => void
  // Открыть найденное сообщение: чат и место в его ленте
  onOpenMessage: (chatId: string, pos: number) => void
  onMenu: () => void
  onDevices: () => void
  // Заблокировать приложение; null — код-пароль не задан, и блокировать нечем
  onLock: (() => void) | null
}

// Левая колонка: кнопка меню, поиск, замок и список чатов. Всё остальное (адрес, устройства, новый чат) — в меню.
// Поиск находит и чаты по названию, и сообщения в переписке: тогда список делится на «Чаты» и «Сообщения»
export function Sidebar({ profile, chats, activeId, silent, update, onSelect, onOpenMessage, onMenu, onDevices, onLock }: Props) {
  const [query, setQuery] = useState('')
  // Найденное сообщение, которое открыли последним: «чат:место»
  const [opened, setOpened] = useState<string | null>(null)
  // Подключённое устройство ещё не получило личную базу: пустой список надо объяснить
  const waiting = profile !== null && !profile.accountReady
  const shown = filterChats(chats, query)
  const twin = twinFinder(chats)
  const search = useMessageSearch(query)
  const chatOf = (id: string) => chats.find((chat) => chat.id === id || chat.formerly.includes(id)) ?? null
  // Найденное в чатах, которые окно знает. Чат мог только что пропасть из списка
  const found = search.found === null ? [] : search.found.results.flatMap((one) => {
    const chat = chatOf(one.chatId)
    return chat === null ? [] : [{ one, chat }]
  })
  // Сообщения ещё ищутся, а чатов не нашлось: «Ничего не найдено» пока рано
  const nothing = shown.length === 0 && (!search.active || (search.fresh && found.length === 0))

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
        {chats.length > 0 && nothing && (
          <Text tone="muted" className={s.note} data-testid="chat-search-empty">
            Ничего не найдено
          </Text>
        )}
        {/* Разделы нужны, только когда нашлось и то и другое: без сообщений список чатов выглядит как всегда */}
        {found.length > 0 && shown.length > 0 && <ListHeading data-testid="found-chats-heading">Чаты</ListHeading>}
        {shown.map((chat) => (
          <ChatRow key={chat.id} chat={chat} selected={chat.id === activeId} twin={twin(chat)} onSelect={onSelect} />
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
    </aside>
  )
}
