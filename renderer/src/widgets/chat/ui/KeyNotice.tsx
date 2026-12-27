import { useKeyNotice, type ChatInfo } from '@/entities/chat'
import { Notice } from '@/shared/ui'
import s from './KeyNotice.module.css'

// Ключ чата сменился, а нового здесь или у собеседника ещё нет
export function KeyNotice({ chat }: { chat: ChatInfo }) {
  const text = useKeyNotice(chat)
  if (text === null) return null
  return (
    <Notice className={s.root} data-testid="key-notice" data-moving={chat.moving}>
      {text}
    </Notice>
  )
}
