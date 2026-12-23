import { useCallback, useEffect, useState } from 'react'
import { fetchRoomReach } from '@/entities/call'
import { membersOf, useReach, type ChatInfo, type ReachState } from '@/entities/chat'
import { MAX_PEOPLE } from '../lib/people'

// Кого из участников группы позвать в звонок. present — адреса тех, кто уже в звонке или кого сейчас зовут.
// Сразу отмечены первые, кто на связи, сколько поместится
export function useRoomPeople(chat: ChatInfo, present: string[]) {
  const fetch = useCallback(async () => (await fetchRoomReach(chat.id)).map(({ address, state }) => ({ chatId: address, state })), [chat.id])
  const reach = useReach(fetch)
  const [picked, setPicked] = useState<string[] | null>(null)

  const people = membersOf(chat).filter(({ me, address }) => !me && !present.includes(address))
  const stateOf = (address: string) => reach?.get(address) ?? 'offline'
  const room = MAX_PEOPLE - 1 - present.length
  // Пока окно открыто, человек мог обновиться или выйти из сети: считаем только тех, кого позвать можно
  const chosen = (picked ?? []).filter((address) => people.some((one) => one.address === address) && stateOf(address) !== 'outdated')

  // Кого отметить сразу: сначала тех, кто на связи, потом остальных, пока есть места
  useEffect(() => {
    if (reach === null || picked !== null) return
    const order = (state: ReachState) => (state === 'online' ? 0 : 1)
    const ready = people.filter(({ address }) => stateOf(address) !== 'outdated')
    ready.sort((x, y) => order(stateOf(x.address)) - order(stateOf(y.address)))
    setPicked(ready.slice(0, Math.max(0, room)).map(({ address }) => address))
  })

  const toggle = (address: string, on: boolean) => setPicked(on ? [...chosen, address] : chosen.filter((one) => one !== address))
  return { people, stateOf, chosen, toggle, full: room - chosen.length <= 0 }
}
