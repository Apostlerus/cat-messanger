import { useCallback, useState } from 'react'
import { CHAT_TABS, type ChatTab } from '@/entities/chat'

// Какая вкладка списка чатов открыта. Помнится на этом устройстве, между запусками
const KEY = 'kot.chats.tab'

function stored(): ChatTab {
  try {
    const value = localStorage.getItem(KEY)
    return CHAT_TABS.some(({ id }) => id === value) ? (value as ChatTab) : 'all'
  } catch {
    return 'all'
  }
}

export function useChatTab() {
  const [tab, setTab] = useState<ChatTab>(stored)
  const choose = useCallback((next: ChatTab) => {
    setTab(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Не запомнилось — откроется «Все»
    }
  }, [])
  return [tab, choose] as const
}
