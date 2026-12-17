import { usePhoto } from '@/shared/api'
import { Avatar, Text } from '@/shared/ui'
import { type Profile } from '../model/types'
import s from './ViewerCard.module.css'

// Кто я: кружок с аватаркой и точкой своего состояния, рядом имя и имя этого устройства. Стоит в шапке меню: она невысокая, чтобы меню помещалось в окно целиком
export function ViewerCard({ profile }: { profile: Profile | null }) {
  const name = profile === null ? '' : profile.name
  const unset = name === ''
  const photo = usePhoto(profile === null ? null : profile.avatar)
  return (
    <div className={s.root}>
      <Avatar seed={profile === null ? null : profile.address} name={name} size={56} photo={photo} state={profile === null ? null : profile.state} />
      <div className={s.text}>
        <Text as="div" size="xl" tone={unset ? 'muted' : 'default'} weight={unset ? 'normal' : 'bold'} data-testid="my-name" data-name={name}>
          {unset ? 'Имя не задано' : name}
        </Text>
        <Text as="div" tone="muted" data-testid="my-device" title="Имя этого устройства">
          {profile === null ? '' : profile.deviceName}
        </Text>
      </div>
    </div>
  )
}
