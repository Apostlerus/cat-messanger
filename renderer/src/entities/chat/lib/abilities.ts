import { type ChatInfo } from '../model/types'
import { membersOf } from './person'
import { isSaved } from './saved'

// Можно ли писать в чат с этого устройства. revoked — само устройство отозвано
export const canWriteIn = (chat: ChatInfo, revoked: boolean) =>
  chat.state === 'ready' && !revoked && (chat.group === null || !chat.group.outdated)

// Есть ли кому позвонить: собеседник вошёл в чат, а в группе есть кто-то кроме нас.
// calling — уже идёт звонок: второй не начать
export const canCallIn = (chat: ChatInfo, revoked: boolean, calling: boolean) =>
  !calling && !isSaved(chat) && canWriteIn(chat, revoked) && (chat.group === null ? chat.peerJoined : membersOf(chat).some(({ me }) => !me))

// Можно ли удалить чат: пока это только группа, в которой нас больше нет
export const canEraseIn = (chat: ChatInfo) => chat.group !== null && (chat.state === 'left' || chat.state === 'removed')

// Известно ли, с кем чат: пока данные чата не получены, собеседник неизвестен и показать о нём нечего
export const chatKnown = (chat: ChatInfo) => (chat.group !== null ? chat.group.people.length > 0 : chat.peer !== null)
