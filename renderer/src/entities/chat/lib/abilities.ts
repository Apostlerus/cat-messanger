import { type ChatInfo } from '../model/types'
import { membersOf } from './person'

// Можно ли писать в чат с этого устройства. revoked — само устройство отозвано
export const canWriteIn = (chat: ChatInfo, revoked: boolean) =>
  chat.state === 'ready' && !revoked && (chat.group === null || !chat.group.outdated)

// Есть ли кому позвонить: собеседник вошёл в чат, а в группе есть кто-то кроме нас.
// calling — уже идёт звонок: второй не начать
export const canCallIn = (chat: ChatInfo, revoked: boolean, calling: boolean) =>
  !calling && canWriteIn(chat, revoked) && (chat.group === null ? chat.peerJoined : membersOf(chat).some(({ me }) => !me))

// Известно ли, с кем чат: пока данные чата не получены, собеседник неизвестен и показать о нём нечего
export const chatKnown = (chat: ChatInfo) => (chat.group !== null ? chat.group.people.length > 0 : chat.peer !== null)

// Вкладки над списком чатов: все, только чаты на двоих, только группы
export type ChatTab = 'all' | 'personal' | 'groups'
export const CHAT_TABS: { id: ChatTab; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'personal', label: 'Личные' },
  { id: 'groups', label: 'Группы' }
]

export const chatsInTab = (chats: ChatInfo[], tab: ChatTab) =>
  tab === 'all' ? chats : chats.filter((chat) => (chat.group !== null) === (tab === 'groups'))

// Число у вкладки: в скольких её чатах есть непрочитанное. Приглашение в группу тоже ждёт ответа
export const tabUnread = (chats: ChatInfo[], tab: ChatTab) =>
  chatsInTab(chats, tab).filter((chat) => chat.unread > 0 || chat.state === 'invited').length
