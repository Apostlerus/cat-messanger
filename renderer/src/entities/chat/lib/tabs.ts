import { t } from '@/shared/lang'
import { type ChatInfo } from '../model/types'
import { type CustomTab, type TabLayout } from '../model/tabs'
import { isGroup } from './saved'

// Вкладки над списком чатов: готовые «Все», «Личные», «Группы» и свои (core/tabs.js)

export const TAB_ALL = 'all'
export const BUILT_IN_TABS: Record<string, string> = { all: t('Все'), personal: t('Личные'), groups: t('Группы') }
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

// Чат во вкладке галочкой «все чаты на двоих» или «все группы»: по одному его оттуда не убрать.
// «Сохранённые» — не чат на двоих и не группа: в свою вкладку они попадают, только если их выбрали
export const inTabByFlag = (chat: ChatInfo, tab: Pick<CustomTab, 'personal' | 'groups'>) => (tab.personal && chat.group === null) || (tab.groups && isGroup(chat))
// Чат отметили во вкладке вручную
export const inTabByHand = (chat: ChatInfo, tab: CustomTab) => chat.key !== null && tab.chats.includes(chat.key)

// Не выбраны ни чаты, ни «все чаты на двоих», ни «все группы»
const unpicked = (tab: CustomTab) => tab.chats.length === 0 && !tab.personal && !tab.groups

// Место ли чату во вкладке. Ничего не выбрано — вкладка пустая. Но с одной галочкой «только непрочитанные»
// выбирать нечего: в ней все чаты, где есть новое
const belongs = (chat: ChatInfo, tab: CustomTab) => (unpicked(tab) ? tab.unread : inTabByHand(chat, tab) || inTabByFlag(chat, tab))

// Чаты вкладки. keep — чат, открытый из этой вкладки: во вкладке «только непрочитанные» он не пропадает, пока его читают
export function chatsInTab(chats: ChatInfo[], entry: TabEntry, keep: string | null = null) {
  if (entry.id === TAB_ALL) return chats
  // «Сохранённые» стоят среди личных
  if (entry.custom === null) return chats.filter((chat) => isGroup(chat) === (entry.id === 'groups'))
  const tab = entry.custom
  return chats.filter((chat) => belongs(chat, tab) && (!tab.unread || chatFresh(chat) || chat.id === keep))
}

// Число у вкладки: в скольких её чатах есть новое, которое зовёт человека. Чат без звука в него не входит
export const tabUnread = (chats: ChatInfo[], entry: TabEntry) => chatsInTab(chats, entry).filter((chat) => chat.waits > 0).length

// Что пишет пустая вкладка
export function emptyTabText(entry: TabEntry) {
  if (entry.id === 'groups') return t('Групп пока нет. Новая группа — в меню слева вверху.')
  if (entry.id === 'personal') return t('Чатов на двоих пока нет. Новый чат — кнопка рядом с поиском.')
  if (entry.custom !== null && entry.custom.unread) return t('Здесь всё прочитано.')
  return t('Во вкладке пока нет чатов. Добавить — правой кнопкой по чату → «Во вкладку…» или по самой вкладке → «Изменить вкладку…».')
}

// Что выйдет, если убрать чат из своей вкладки
export interface TabParting {
  // Вкладка без этого чата
  rest: CustomTab
  // Больше чата нет ни в одной своей вкладке
  last: boolean
  // Выбирать во вкладке стало нечего, и она откроется всем чатам, где есть новое
  opens: boolean
}

// Убрать чат из вкладки. Строка вместо ответа — почему по одному его не убрать
export function leaveTab(chat: ChatInfo, tab: CustomTab, layout: TabLayout | null): TabParting | string {
  if (inTabByFlag(chat, tab)) return chat.group === null ? t('Во вкладке все чаты на двоих') : t('Во вкладке все группы')
  if (!inTabByHand(chat, tab)) return t('Во вкладке все чаты, где есть новое')
  const rest = { ...tab, chats: tab.chats.filter((key) => key !== chat.key) }
  const others = layout === null ? [] : layout.tabs.filter((one) => one.id !== tab.id)
  return { rest, last: !others.some((one) => inTabByHand(chat, one) || inTabByFlag(chat, one)), opens: unpicked(rest) && rest.unread }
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
