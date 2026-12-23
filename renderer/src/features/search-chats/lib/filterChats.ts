import { chatName, type ChatInfo } from '@/entities/chat'
import { shortAddress } from '@/shared/lib'

// Подходит ли чат под набранное в поиске: ищем в имени, в подписи и в адресе, у группы — в названии.
// «Сохранённые» находятся и по-русски, и на языке окна
function matches(chat: ChatInfo, needle: string): boolean {
  const fields = [chat.group === null ? '' : chat.group.title, chatName(chat), chat.contactName, chat.peerName, chat.peer ?? '', chat.peer === null ? '' : shortAddress(chat.peer)]
  return fields.some((field) => field.toLowerCase().includes(needle))
}

// Чаты, подходящие под набранное в поиске. Пустой запрос — все чаты
export function filterChats(chats: ChatInfo[], query: string): ChatInfo[] {
  const needle = query.trim().toLowerCase()
  return needle === '' ? chats : chats.filter((chat) => matches(chat, needle))
}
