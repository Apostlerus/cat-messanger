import { usePhoto } from '@/shared/api'
import { Avatar } from '@/shared/ui'
import { type Person } from '../model/types'

// Кружок участника группы: такой же, как у чата с ним, с аватаркой и точкой состояния
export function PersonAvatar({ person, size, active }: { person: Person; size?: number; active?: boolean }) {
  const photo = usePhoto(person.avatar)
  return (
    <Avatar
      seed={person.address}
      name={person.contactName || person.name}
      size={size}
      active={active}
      photo={photo}
      state={person.online === true ? (person.presence ?? null) : null}
    />
  )
}
