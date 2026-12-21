import { candidatesOf, chatTitle, fetchCandidates, NOBODY_TO_INVITE, REACH_TEXTS, twinFinder, useReach, type ChatInfo } from '@/entities/chat'
import { shortAddress } from '@/shared/lib'
import { CheckRow, Text } from '~/shared/ui'
import { ChatAvatar } from './ChatAvatar'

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

// Кого позвать в группу: собеседники из своих чатов, с отметками. Правила и слова — общие с компьютером
export function GroupCandidates({ chats, present, room, picked, onChange }: Props) {
  const reach = useReach(fetchCandidates)
  if (reach === null) return null
  const people = candidatesOf(chats, reach, present)
  if (people.length === 0) {
    return (
      <Text tone="muted" testID="group-nobody">
        {NOBODY_TO_INVITE}
      </Text>
    )
  }
  const twin = twinFinder(chats)
  const full = picked.length >= room
  return (
    <>
      {people.map((chat) => {
        const state = reach.get(chat.id) ?? 'offline'
        const checked = picked.includes(chat.id)
        return (
          <CheckRow
            key={chat.id}
            testID="group-candidate"
            leading={<ChatAvatar chat={chat} size={40} />}
            label={chatTitle(chat)}
            hint={(twin(chat) && chat.peer !== null ? shortAddress(chat.peer) + ' · ' : '') + REACH_TEXTS[state]}
            checked={checked}
            disabled={!checked && full}
            onChange={(on) => onChange(on ? [...picked, chat.id] : picked.filter((id) => id !== chat.id))}
          />
        )
      })}
    </>
  )
}
