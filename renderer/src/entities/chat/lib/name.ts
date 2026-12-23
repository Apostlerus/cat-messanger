import { t } from '@/shared/lang'
import { shortAddress } from '@/shared/lib'
import { type ChatInfo } from '../model/types'
import { isSaved, SAVED_TITLE } from './saved'

// Имя собеседника: подпись, которую дал владелец устройства, а без неё — как собеседник называет себя.
// Пустая строка — имени нет. У группы это её название, а «Сохранённые» названы на языке окна: в базе чата имя русское
export const chatName = (chat: Pick<ChatInfo, 'group' | 'contactName' | 'peerName'>) =>
  isSaved(chat) ? SAVED_TITLE : chat.group !== null ? chat.group.title : chat.contactName || chat.peerName

// Как чат называется в списке и в шапке: имя, а без имени — короткий адрес
export function chatTitle(chat: ChatInfo): string {
  const name = chatName(chat)
  if (name !== '') return name
  if (chat.group !== null) return t('Группа')
  return chat.peer === null ? t('Новый чат') : shortAddress(chat.peer)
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
