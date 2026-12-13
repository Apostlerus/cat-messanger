import { useState } from 'react'
import { UpdateNotice, type Update } from '@/features/apply-update'
import { ChatSearchField, filterChats } from '@/features/search-chats'
import { ChatRow, twinFinder, type ChatInfo } from '@/entities/chat'
import { SilentDevicesNotice, type DeviceInfo } from '@/entities/device'
import { WaitingAccountNotice, type Profile } from '@/entities/viewer'
import { Bar, IconButton, LockIcon, MenuIcon, Text } from '@/shared/ui'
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
  onMenu: () => void
  onDevices: () => void
  // Заблокировать приложение; null — код-пароль не задан, и блокировать нечем
  onLock: (() => void) | null
}

// Левая колонка: кнопка меню, поиск, замок и список чатов. Всё остальное (адрес, устройства, новый чат) — в меню
export function Sidebar({ profile, chats, activeId, silent, update, onSelect, onMenu, onDevices, onLock }: Props) {
  const [query, setQuery] = useState('')
  // Подключённое устройство ещё не получило личную базу: пустой список надо объяснить
  const waiting = profile !== null && !profile.accountReady
  const shown = filterChats(chats, query)
  const twin = twinFinder(chats)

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

      <nav className={s.list} data-testid="chat-list" data-count={chats.length} data-shown={shown.length}>
        {chats.length === 0 && !waiting && (
          <Text tone="muted" className={s.note} data-testid="chat-list-empty">
            Чатов пока нет. Новый чат и вход по приглашению — в меню слева вверху.
          </Text>
        )}
        {chats.length > 0 && shown.length === 0 && (
          <Text tone="muted" className={s.note} data-testid="chat-search-empty">
            Ничего не найдено
          </Text>
        )}
        {shown.map((chat) => (
          <ChatRow key={chat.id} chat={chat} selected={chat.id === activeId} twin={twin(chat)} onSelect={onSelect} />
        ))}
      </nav>
    </aside>
  )
}
