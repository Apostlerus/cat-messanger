import { shortAddress } from '@/shared/lib'
import { CheckItem } from '@/shared/ui'
import { chatTitle, twinFinder } from '../lib/name'
import { type ChatInfo, type ReachState } from '../model/types'
import { ChatAvatar } from './ChatAvatar'
import s from './PeoplePicker.module.css'

interface Props {
  // Все чаты: по ним видно, есть ли у человека тёзка
  chats: ChatInfo[]
  // Кого показать: чаты на двоих, в каждом свой собеседник
  people: ChatInfo[]
  reach: Map<string, ReachState>
  // Что значит каждое состояние словами
  states: Record<ReachState, string>
  // Можно ли выбрать человека со старой сборкой
  allowOutdated?: boolean
  // id выбранных чатов
  picked: string[]
  // Больше выбрать нельзя: мест нет
  full: boolean
  onChange: (picked: string[]) => void
  'data-testid': string
}

// Выбор людей из своих чатов: список с отметками
export function PeoplePicker({ chats, people, reach, states, allowOutdated = false, picked, full, onChange, 'data-testid': testId }: Props) {
  const twin = twinFinder(chats)
  return (
    <div className={s.root}>
      {people.map((chat) => {
        const state = reach.get(chat.id) ?? 'offline'
        const checked = picked.includes(chat.id)
        return (
          <CheckItem
            key={chat.id}
            data-testid={testId}
            data-chat-id={chat.id}
            data-state={state}
            leading={<ChatAvatar chat={chat} size={36} />}
            label={chatTitle(chat)}
            hint={(twin(chat) && chat.peer !== null ? shortAddress(chat.peer) + ' · ' : '') + states[state]}
            checked={checked}
            disabled={(state === 'outdated' && !allowOutdated) || (!checked && full)}
            onChange={(value) => onChange(value ? [...picked, chat.id] : picked.filter((id) => id !== chat.id))}
          />
        )
      })}
    </div>
  )
}
