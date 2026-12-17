import { useCallback, useState } from 'react'
import { TAB_ALL } from '@/entities/chat'

// Какая вкладка списка чатов открыта: all, personal, groups или id своей. Помнится на этом устройстве, между
// запусками. Вкладки могло уже не стать (её удалили или спрятали) — тогда список сам откроет «Все»
const KEY = 'kot.chats.tab'

function stored(): string {
  try {
    return localStorage.getItem(KEY) ?? TAB_ALL
  } catch {
    return TAB_ALL
  }
}

export function useChatTab() {
  const [tab, setTab] = useState<string>(stored)
  const choose = useCallback((next: string) => {
    setTab(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Не запомнилось — откроется «Все»
    }
  }, [])
  return [tab, choose] as const
}
