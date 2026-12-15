import { Avatar } from '@/shared/ui'
import { type Person } from '../model/types'

// Кружок участника группы: такой же, как у чата с ним
export function PersonAvatar({ person, size, active }: { person: Person; size?: number; active?: boolean }) {
  return <Avatar seed={person.address} name={person.contactName || person.name} size={size} active={active} />
}
