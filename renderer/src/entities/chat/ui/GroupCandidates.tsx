import { Text } from '@/shared/ui'
import { fetchCandidates } from '../api/groupApi'
import { candidatesOf, NOBODY_TO_INVITE, REACH_TEXTS } from '../lib/reach'
import { useReach } from '../model/useReach'
import { type ChatInfo } from '../model/types'
import { PeoplePicker } from './PeoplePicker'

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
  const people = candidatesOf(chats, reach, present)
  if (people.length === 0) {
    return (
      <Text tone="muted" data-testid="group-nobody">
        {NOBODY_TO_INVITE}
      </Text>
    )
  }
  return (
    <PeoplePicker
      data-testid="group-candidate"
      chats={chats}
      people={people}
      reach={reach}
      states={REACH_TEXTS}
      allowOutdated
      picked={picked}
      full={picked.length >= room}
      onChange={onChange}
    />
  )
}
