import { useState } from 'react'
import { fetchReach } from '@/entities/call'
import { useReach, type ChatInfo } from '@/entities/chat'
import { MAX_PEOPLE } from '../lib/people'

// Кого из своих собеседников позвать в групповой звонок. present — чаты тех, кто уже в звонке или кого сейчас зовут
export function useGather(chats: ChatInfo[], present: string[]) {
  const reach = useReach(fetchReach)
  const [picked, setPicked] = useState<string[]>([])
  const people = reach === null ? [] : chats.filter(({ id }) => reach.has(id) && !present.includes(id))
  // Пока окно открыто, человек мог обновиться или выйти из сети: считаем только тех, кого позвать можно
  const chosen = picked.filter((id) => people.some((chat) => chat.id === id && reach?.get(id) !== 'outdated'))
  return { reach, people, chosen, choose: setPicked, full: MAX_PEOPLE - 1 - present.length - chosen.length <= 0 }
}
