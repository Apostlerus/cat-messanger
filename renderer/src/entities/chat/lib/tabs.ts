import { type ChatInfo } from '../model/types'
import { type CustomTab, type TabLayout } from '../model/tabs'
import { isGroup } from './saved'

// Вкладки над списком чатов: готовые «Все», «Личные», «Группы» и свои (core/tabs.js)

export const TAB_ALL = 'all'
export const BUILT_IN_TABS: Record<string, string> = { all: 'Все', personal: 'Личные', groups: 'Группы' }
// Как в core/tabs.js
export const MAX_TABS = 32
export const MAX_TAB_NAME = 40

export interface TabEntry {
  id: string
  label: string
  // Своя вкладка; null — готовая
  custom: CustomTab | null
}

// Вкладки строкой, по порядку: «Все» первая, дальше порядок из ядра без спрятанных.
// all — и спрятанные тоже (для окна «Вкладки»)
export function tabRow(layout: TabLayout | null, all = false): TabEntry[] {
  const order = layout === null ? ['personal', 'groups'] : layout.order
  const hidden = layout === null || all ? [] : layout.hidden
  const row: TabEntry[] = [{ id: TAB_ALL, label: BUILT_IN_TABS.all, custom: null }]
  for (const id of order) {
    if (hidden.includes(id)) continue
    if (id in BUILT_IN_TABS) row.push({ id, label: BUILT_IN_TABS[id], custom: null })
    else {
      const custom = layout === null ? undefined : layout.tabs.find((tab) => tab.id === id)
      if (custom !== undefined) row.push({ id, label: custom.name, custom })
    }
  }
  return row
}

// В чате есть что-то новое: непрочитанное или приглашение в группу
export const chatFresh = (chat: ChatInfo) => chat.unread > 0 || chat.state === 'invited'

// Выбран ли чат во вкладке вручную или галочкой. Без выбора совсем — «все чаты» (так бывает у вкладки
// из одной галочки «только непрочитанные»)
function picked(chat: ChatInfo, tab: CustomTab) {
  if (tab.chats.length === 0 && !tab.personal && !tab.groups) return true
  // «Сохранённые» — не чат на двоих и не группа: в свою вкладку они попадают, только если их выбрали
  return (chat.key !== null && tab.chats.includes(chat.key)) || (tab.personal && chat.group === null) || (tab.groups && isGroup(chat))
}

// Чаты вкладки. keep — чат, открытый из этой вкладки: во вкладке «только непрочитанные» он не пропадает, пока его читают
export function chatsInTab(chats: ChatInfo[], entry: TabEntry, keep: string | null = null) {
  if (entry.id === TAB_ALL) return chats
  // «Сохранённые» стоят среди личных
  if (entry.custom === null) return chats.filter((chat) => isGroup(chat) === (entry.id === 'groups'))
  const tab = entry.custom
  return chats.filter((chat) => picked(chat, tab) && (!tab.unread || chatFresh(chat) || chat.id === keep))
}

// Число у вкладки: в скольких её чатах есть новое
export const tabUnread = (chats: ChatInfo[], entry: TabEntry) => chatsInTab(chats, entry).filter(chatFresh).length

// Что пишет пустая вкладка
export function emptyTabText(entry: TabEntry) {
  if (entry.id === 'groups') return 'Групп пока нет. Новая группа — в меню слева вверху.'
  if (entry.id === 'personal') return 'Чатов на двоих пока нет. Новый чат — в меню слева вверху.'
  if (entry.custom !== null && entry.custom.unread) return 'Здесь всё прочитано.'
  return 'Во вкладке пока нет чатов. Добавить — правой кнопкой по вкладке → «Изменить вкладку».'
}

// Новый порядок, когда вкладку moved перетащили к вкладке target: встаёт перед ней (before) или после
export function moveTab(order: string[], moved: string, target: string, before: boolean) {
  if (moved === target) return order
  const rest = order.filter((id) => id !== moved)
  const at = rest.indexOf(target)
  if (at < 0) return order
  rest.splice(before ? at : at + 1, 0, moved)
  return rest
}
