import { useCallback, useState, type DragEvent } from 'react'
import { UpdateNotice, type Update } from '@/features/apply-update'
import { ChatMenu, NotifyDialog, type ChatAction } from '@/features/chat-actions'
import { ChatTabsDialog, RemoveFromTabDialog, RemoveTabDialog, TabMenu, TabsDialog, type TabsStart } from '@/features/chat-tabs'
import { ChatSearchField, filterChats } from '@/features/search-chats'
import { FoundMessageRow, useMessageSearch } from '@/features/search-messages'
import { GuestsNotice } from '@/features/welcome-guests'
import {
  arrangeTabs,
  canCallIn,
  canWriteIn,
  ChatRow,
  chatsInTab,
  emptyTabText,
  isSaved,
  leaveTab,
  MAX_TABS,
  moveTab,
  SavedRow,
  TAB_ALL,
  tabRow,
  tabUnread,
  twinFinder,
  type ChatInfo,
  type CustomTab,
  type TabLayout,
  type TabParting
} from '@/entities/chat'
import { SilentDevicesNotice, type DeviceInfo } from '@/entities/device'
import { WaitingAccountNotice, type Profile } from '@/entities/viewer'
import { t } from '@/shared/lang'
import { Bar, cx, IconButton, ListHeading, LockIcon, MenuIcon, NewChatIcon, NewTabIcon, Tab, Tabs, Text } from '@/shared/ui'
import { useChatTab } from '../model/useChatTab'
import s from './Sidebar.module.css'

interface Props {
  profile: Profile | null
  chats: ChatInfo[]
  // Свои вкладки и порядок вкладок; null — ещё не прочитаны
  tabs: TabLayout | null
  activeId: string | null
  // Свои устройства, которые давно молчат
  silent: DeviceInfo[]
  // Новая версия приложения
  update: Update
  // Это устройство отозвано и уже идёт звонок: от этого зависит, что можно из меню чата
  revoked: boolean
  calling: boolean
  onSelect: (id: string) => void
  // Открыть «Сохранённые», когда такого чата ещё нет: ядро его заведёт
  onSaved: () => void
  // Приняли гостя по приглашению в Kot: открыть его чат
  onGuest: (id: string) => void
  // Пункт меню чата, который делает сам чат: открыть его и позвонить, показать сведения, спросить о выходе
  onChatAction: (id: string, action: ChatAction) => void
  // Открыть найденное сообщение: чат и место в его ленте
  onOpenMessage: (chatId: string, pos: number) => void
  onMenu: () => void
  // «Новый чат»: по адресу собеседника
  onNew: () => void
  onDevices: () => void
  // Заблокировать приложение; null — код-пароль не задан, и блокировать нечем
  onLock: (() => void) | null
}

// Левая колонка: кнопка меню, поиск, «Новый чат», замок, вкладки и список чатов. Всё остальное (адрес, группы,
// приглашения, настройки) — в меню. Вкладки — «Все», «Личные», «Группы» и свои (core/tabs.js); «Все» всегда первая, остальные можно
// переставить мышью, а у вкладки по правой кнопке — меню. Поиск находит и чаты по названию, и сообщения в
// переписке, во всех чатах, какая бы вкладка ни была открыта: на время поиска вкладок нет, а список делится на
// «Чаты» и «Сообщения». Правая кнопка мыши на чате открывает его меню
export function Sidebar({ profile, chats, tabs, activeId, silent, update, revoked, calling, onSelect, onSaved, onGuest, onChatAction, onOpenMessage, onMenu, onNew, onDevices, onLock }: Props) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useChatTab()
  const row = tabRow(tabs)
  // Открытая вкладка; если её удалили или спрятали — «Все»
  const current = row.find((entry) => entry.id === tab) ?? row[0]
  // Меню вкладки, окно вкладок, окно «Вкладки чата», вкладка, которую тащат мышью
  const [tabMenu, setTabMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const tabMenuEntry = tabMenu === null ? null : (row.find((entry) => entry.id === tabMenu.id) ?? null)
  const [tabsDialog, setTabsDialog] = useState<TabsStart | null>(null)
  const [chatTabs, setChatTabs] = useState<string | null>(null)
  const chatTabsChat = chatTabs === null ? null : (chats.find((chat) => chat.id === chatTabs) ?? null)
  // Чат, для которого выбирают, о чём уведомлять
  const [notifying, setNotifying] = useState<string | null>(null)
  const notifyChat = notifying === null ? null : (chats.find((chat) => chat.id === notifying) ?? null)
  // О чём спрашиваем: удалить ли вкладку, убрать ли чат из вкладки
  const [removing, setRemoving] = useState<CustomTab | null>(null)
  const [parting, setParting] = useState<{ chat: ChatInfo; parting: TabParting } | null>(null)
  const menuAction = (chat: ChatInfo, action: ChatAction) => {
    if (action === 'tabs') setChatTabs(chat.id)
    else if (action === 'notify') setNotifying(chat.id)
    else if (action === 'untab') {
      const plan = current.custom === null ? '' : leaveTab(chat, current.custom, tabs)
      if (typeof plan !== 'string') setParting({ chat, parting: plan })
    } else onChatAction(chat.id, action)
  }
  // Чат, открытый из этой вкладки: во вкладке «только непрочитанные» он не пропадает, пока его читают.
  // Чат, открытый в другой вкладке, сюда не попадает
  const [kept, setKept] = useState<{ tab: string; id: string } | null>(null)
  const select = (id: string) => {
    setKept({ tab: current.id, id })
    onSelect(id)
  }
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<{ id: string; before: boolean } | null>(null)
  const own = tabs === null ? 0 : tabs.tabs.length
  // Перетащили вкладку: новый порядок сразу уходит в ядро и на все свои устройства
  const drop = (target: string, before: boolean) => {
    const moved = dragging
    setDragging(null)
    setDropAt(null)
    if (moved === null || tabs === null || moved === target) return
    arrangeTabs(moveTab(tabs.order, moved, target, before), tabs.hidden).catch(() => {})
  }
  const side = (evt: DragEvent<HTMLElement>) => {
    const box = evt.currentTarget.getBoundingClientRect()
    return evt.clientX < box.left + box.width / 2
  }
  // Меню чата: какого и где открыто
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuChat = menu === null ? null : (chats.find((chat) => chat.id === menu.id) ?? null)
  // Найденное сообщение, которое открыли последним: «чат:место»
  const [opened, setOpened] = useState<string | null>(null)
  // Подключённое устройство ещё не получило личную базу: пустой список надо объяснить
  const waiting = profile !== null && !profile.accountReady
  // «Не беспокоить»: новое в списке не выделяется конвертом, остаётся число
  const quiet = profile !== null && profile.state === 'dnd'
  const searching = query.trim() !== ''
  // Вкладки делят список, только пока не ищут
  const inTab = searching ? chats : chatsInTab(chats, current, kept !== null && kept.tab === current.id && kept.id === activeId ? activeId : null)
  const shown = filterChats(inTab, query)
  // Чата «Сохранённые» ещё нет: в «Все» и «Личные» на его месте строка, которая его откроет
  const offerSaved = tabs !== null && !waiting && !revoked && !searching && (current.id === TAB_ALL || current.id === 'personal') && !chats.some(isSaved)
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
        <IconButton label={t('Меню')} data-testid="menu-button" onClick={onMenu}>
          <MenuIcon />
        </IconButton>
        <ChatSearchField value={query} onChange={setQuery} />
        <IconButton label={t('Новый чат')} disabled={revoked} data-testid="sidebar-new-chat" onClick={onNew}>
          <NewChatIcon />
        </IconButton>
        {onLock !== null && (
          <IconButton label={t('Заблокировать (Ctrl+L)')} data-testid="lock-button" onClick={onLock}>
            <LockIcon />
          </IconButton>
        )}
      </Bar>

      <UpdateNotice update={update} />
      <SilentDevicesNotice silent={silent} onOpen={onDevices} />
      {waiting && <WaitingAccountNotice />}
      {!revoked && <GuestsNotice onAccepted={onGuest} />}

      {chats.length > 0 && !searching && (
        <div className={s.tabsRow}>
          <Tabs label={t('Какие чаты показать')} className={s.tabs} data-testid="chat-tabs" data-tab={current.id}>
            {row.map((entry) => (
              <Tab
                key={entry.id}
                label={entry.label}
                count={tabUnread(chats, entry)}
                selected={current.id === entry.id}
                className={cx(dragging === entry.id && s.dragged, dropAt !== null && dropAt.id === entry.id && (dropAt.before ? s.dropBefore : s.dropAfter))}
                data-testid="chat-tab"
                data-tab={entry.id}
                data-custom={entry.custom !== null}
                title={entry.id === TAB_ALL ? t('Правая кнопка — меню вкладок') : t('Чатов с новым. Правая кнопка — меню вкладки, мышью можно перетащить')}
                draggable={entry.id !== TAB_ALL}
                onClick={() => setTab(entry.id)}
                onContextMenu={(evt) => {
                  evt.preventDefault()
                  setTabMenu({ id: entry.id, x: evt.clientX, y: evt.clientY })
                }}
                onDragStart={(evt) => {
                  setDragging(entry.id)
                  evt.dataTransfer.effectAllowed = 'move'
                  evt.dataTransfer.setData('text/plain', entry.label)
                }}
                onDragEnd={() => {
                  setDragging(null)
                  setDropAt(null)
                }}
                onDragOver={(evt) => {
                  // «Все» всегда первая: перед ней не встать
                  if (dragging === null || dragging === entry.id || entry.id === TAB_ALL) return
                  evt.preventDefault()
                  evt.dataTransfer.dropEffect = 'move'
                  const before = side(evt)
                  if (dropAt === null || dropAt.id !== entry.id || dropAt.before !== before) setDropAt({ id: entry.id, before })
                }}
                onDrop={(evt) => {
                  evt.preventDefault()
                  drop(entry.id, side(evt))
                }}
              />
            ))}
          </Tabs>
          <span className={s.tabAdd}>
            <IconButton label={t('Новая вкладка')} size="s" disabled={own >= MAX_TABS} data-testid="tab-new" onClick={() => setTabsDialog({ view: 'edit', id: null })}>
              <NewTabIcon size={20} />
            </IconButton>
          </span>
        </div>
      )}

      <nav
        className={s.list}
        data-testid="chat-list"
        data-count={chats.length}
        data-shown={shown.length}
        data-found={search.found === null ? 'none' : search.found.total}
        data-found-for={search.found === null ? undefined : search.found.query}
      >
        {offerSaved && <SavedRow onOpen={onSaved} />}
        {chats.length === 0 && !waiting && (
          <Text tone="muted" className={s.note} data-testid="chat-list-empty">
            {t('Чатов пока нет')}
          </Text>
        )}
        {chats.length > 0 && !searching && inTab.length === 0 && !offerSaved && (
          <Text tone="muted" className={s.note} data-testid="chat-tab-empty">
            {emptyTabText(current)}
          </Text>
        )}
        {chats.length > 0 && nothing && (
          <Text tone="muted" className={s.note} data-testid="chat-search-empty">
            {t('Ничего не найдено')}
          </Text>
        )}
        {/* Разделы нужны, только когда нашлось и то и другое: без сообщений список чатов выглядит как всегда */}
        {found.length > 0 && shown.length > 0 && <ListHeading data-testid="found-chats-heading">{t('Чаты')}</ListHeading>}
        {shown.map((chat) => (
          <ChatRow
            key={chat.id}
            chat={chat}
            selected={chat.id === activeId}
            twin={twin(chat)}
            onSelect={select}
            onMenu={(x, y) => setMenu({ id: chat.id, x, y })}
            quiet={quiet}
          />
        ))}
        {found.length > 0 && (
          <ListHeading data-testid="found-messages-heading">
            {search.found!.total > found.length ? t('Сообщения: последние {count} из {total}', { count: found.length, total: search.found!.total }) : t('Сообщения')}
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
            {t('Сообщения не найти: {error}', { error: search.error })}
          </Text>
        )}
      </nav>

      {menu !== null && menuChat !== null && (
        <ChatMenu
          key={menu.id + ':' + menu.x + ':' + menu.y}
          chat={menuChat}
          tab={searching ? null : current.custom}
          layout={tabs}
          x={menu.x}
          y={menu.y}
          canCall={canCallIn(menuChat, revoked, calling)}
          canWrite={canWriteIn(menuChat, revoked)}
          onAction={(action) => menuAction(menuChat, action)}
          onClose={closeMenu}
        />
      )}

      {tabMenu !== null && tabMenuEntry !== null && (
        <TabMenu
          key={tabMenu.id + ':' + tabMenu.x + ':' + tabMenu.y}
          entry={tabMenuEntry}
          layout={tabs}
          x={tabMenu.x}
          y={tabMenu.y}
          onEdit={(id) => setTabsDialog({ view: 'edit', id })}
          onList={() => setTabsDialog({ view: 'list' })}
          onRemove={() => setRemoving(tabMenuEntry.custom)}
          onClose={() => setTabMenu(null)}
        />
      )}

      {tabsDialog !== null && (
        <TabsDialog chats={chats} layout={tabs} start={tabsDialog} onClose={() => setTabsDialog(null)} onCreated={setTab} />
      )}

      {removing !== null && <RemoveTabDialog tab={removing} onClose={() => setRemoving(null)} onRemoved={() => setRemoving(null)} />}
      {parting !== null && <RemoveFromTabDialog chat={parting.chat} parting={parting.parting} onClose={() => setParting(null)} />}

      {notifyChat !== null && <NotifyDialog chat={notifyChat} onClose={() => setNotifying(null)} />}

      {chatTabs !== null && chatTabsChat !== null && (
        <ChatTabsDialog
          chat={chatTabsChat}
          layout={tabs}
          onClose={() => setChatTabs(null)}
          onNew={() => {
            setChatTabs(null)
            setTabsDialog({ view: 'edit', id: null })
          }}
        />
      )}
    </aside>
  )
}
