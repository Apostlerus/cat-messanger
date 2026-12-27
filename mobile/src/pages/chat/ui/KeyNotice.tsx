import { useKeyNotice, type ChatInfo } from '@/entities/chat'
import { Notice, Text } from '~/shared/ui'

// Ключ чата сменился, а нового здесь или у собеседника ещё нет
export function KeyNotice({ chat }: { chat: ChatInfo }) {
  const text = useKeyNotice(chat)
  if (text === null) return null
  return (
    <Notice testID="key-notice">
      <Text size="s">{text}</Text>
    </Notice>
  )
}
