import { shortAddress } from '@/shared/lib'
import { type ChatInfo } from '../model/types'

// Имя собеседника: подпись, которую дал владелец устройства, а без неё — как собеседник называет себя.
// Пустая строка — имени нет. У группы это её название
export const chatName = (chat: Pick<ChatInfo, 'group' | 'contactName' | 'peerName'>) =>
  chat.group !== null ? chat.group.title : chat.contactName || chat.peerName

// Как чат называется в списке и в шапке: имя, а без имени — короткий адрес
export function chatTitle(chat: ChatInfo): string {
  const name = chatName(chat)
  if (name !== '') return name
  if (chat.group !== null) return 'Группа'
  return chat.peer === null ? 'Новый чат' : shortAddress(chat.peer)
}

// Имя собеседник даёт себе сам, и двое могут назваться одинаково. Отвечает, есть ли у чата тёзка в списке:
// таким чатам рядом с именем дописывают адрес. У групп адреса нет, и тёзок среди них не ищем
export function twinFinder(chats: ChatInfo[]): (chat: ChatInfo) => boolean {
  const named = new Map<string, number>()
  for (const chat of chats) {
    if (chat.group !== null) continue
    const name = chatName(chat).toLowerCase()
    if (name !== '') named.set(name, (named.get(name) ?? 0) + 1)
  }
  return (chat) => chat.group === null && (named.get(chatName(chat).toLowerCase()) ?? 0) > 1
}
