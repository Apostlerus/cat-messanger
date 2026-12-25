import { type Profile } from '@/entities/viewer'
import { usePhoto } from '@/shared/api'
import { Avatar } from '~/shared/ui'

// Свой кружок: таким его видят собеседники. null — профиль ещё не прочитан
export function OwnAvatar({ profile, size }: { profile: Profile | null; size: number }) {
  const photo = usePhoto(profile === null ? null : profile.avatar)
  return <Avatar seed={profile === null ? null : profile.address} name={profile === null ? '' : profile.name} size={size} photo={photo} />
}
