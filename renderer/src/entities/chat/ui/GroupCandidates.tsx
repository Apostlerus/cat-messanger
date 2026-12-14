import { Text } from '@/shared/ui'
import { fetchCandidates } from '../api/groupApi'
import { useReach } from '../model/useReach'
import { type ChatInfo, type ReachState } from '../model/types'
import { PeoplePicker } from './PeoplePicker'

const STATES: Record<ReachState, string> = {
  online: 'на связи',
  offline: 'не в сети: приглашение дойдёт, когда вы оба окажетесь в сети',
  outdated: 'нужна новая версия Kot: приглашение дойдёт после обновления'
}

interface Props {
  chats: ChatInfo[]
  // Адреса тех, кто уже в группе или кого уже зовут
  present: string[]
  // Сколько ещё человек поместится в группу
  room: number
  // id выбранных чатов
  picked: string[]
  onChange: (picked: string[]) => void
}

// Кого позвать в группу: собеседники из своих чатов. Приглашение идёт по чату на двоих, поэтому других здесь нет
export function GroupCandidates({ chats, present, room, picked, onChange }: Props) {
  const reach = useReach(fetchCandidates)
  if (reach === null) return null
  const people = chats.filter(({ id, peer }) => reach.has(id) && peer !== null && !present.includes(peer))
  if (people.length === 0) {
    return (
      <Text tone="muted" data-testid="group-nobody">
        Звать пока некого. Позвать можно тех, с кем у вас есть чат и кто в него уже вошёл.
      </Text>
    )
  }
  return (
    <PeoplePicker
      data-testid="group-candidate"
      chats={chats}
      people={people}
      reach={reach}
      states={STATES}
      allowOutdated
      picked={picked}
      full={picked.length >= room}
      onChange={onChange}
    />
  )
}

// Адреса собеседников в этих чатах
export const addressesOf = (chats: ChatInfo[], ids: string[]) => chats.flatMap(({ id, peer }) => (peer !== null && ids.includes(id) ? [peer] : []))
