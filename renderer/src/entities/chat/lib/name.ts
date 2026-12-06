import { shortAddress } from '@/shared/lib'
import { type ChatInfo } from '../model/types'

// Имя собеседника: подпись, которую дал владелец устройства, а без неё — как собеседник называет себя.
// Пустая строка — имени нет
export const chatName = (chat: Pick<ChatInfo, 'contactName' | 'peerName'>) => chat.contactName || chat.peerName

// Как чат называется в списке и в шапке: имя, а без имени — короткий адрес
export function chatTitle(chat: ChatInfo): string {
  const name = chatName(chat)
  if (name !== '') return name
  return chat.peer === null ? 'Новый чат' : shortAddress(chat.peer)
}

// Имя собеседник даёт себе сам, и двое могут назваться одинаково. Отвечает, есть ли у чата тёзка в списке:
// таким чатам рядом с именем дописывают адрес
export function twinFinder(chats: ChatInfo[]): (chat: ChatInfo) => boolean {
  const named = new Map<string, number>()
  for (const chat of chats) {
    const name = chatName(chat).toLowerCase()
    if (name !== '') named.set(name, (named.get(name) ?? 0) + 1)
  }
  return (chat) => (named.get(chatName(chat).toLowerCase()) ?? 0) > 1
}
