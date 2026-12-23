import { chatTitle, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { type PhoneCall } from '~/entities/call'

export const callChat = ({ chatId }: PhoneCall, chats: ChatInfo[]) => chats.find((chat) => chat.id === chatId || (chatId !== null && chat.formerly.includes(chatId))) ?? null

// Чат, по которому звонок называется: у входящего и у звонка вдвоём — собеседник, у звонка из группы — она сама.
// null — групповой звонок из меню, своего чата у него нет
export function namesake(state: PhoneCall, chats: ChatInfo[]): ChatInfo | null {
  const { call } = state
  const chat = callChat(state, chats)
  if (chat === null || call === null || call.group === null || call.group.room || call.stage === 'incoming') return chat
  return null
}

export function callTitle(state: PhoneCall, chats: ChatInfo[]): string {
  const chat = namesake(state, chats)
  return chat === null ? t('Групповой звонок') : chatTitle(chat)
}
