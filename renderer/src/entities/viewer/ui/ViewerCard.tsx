import { Avatar, Text } from '@/shared/ui'
import { type Profile } from '../model/types'
import s from './ViewerCard.module.css'

// Кто я: кружок, имя и имя этого устройства. Стоит в шапке меню
export function ViewerCard({ profile }: { profile: Profile | null }) {
  const name = profile === null ? '' : profile.name
  const unset = name === ''
  return (
    <div className={s.root}>
      <Avatar seed={profile === null ? null : profile.address} name={name} size={56} />
      <Text
        as="div"
        size="xl"
        tone={unset ? 'muted' : 'default'}
        weight={unset ? 'normal' : 'bold'}
        className={s.name}
        data-testid="my-name"
        data-name={name}
      >
        {unset ? 'Имя не задано' : name}
      </Text>
      <Text as="div" tone="muted" className={s.device} data-testid="my-device" title="Имя этого устройства">
        {profile === null ? '' : profile.deviceName}
      </Text>
    </div>
  )
}
