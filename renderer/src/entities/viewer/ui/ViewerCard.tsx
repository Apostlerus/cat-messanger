import { type ReactNode } from 'react'
import { usePhoto } from '@/shared/api'
import { t } from '@/shared/lang'
import { Avatar, Text } from '@/shared/ui'
import { type Profile } from '../model/types'
import s from './ViewerCard.module.css'

interface Props {
  profile: Profile | null
  // Вместо обычного кружка: например, кружок, по которому меняют аватарку
  avatar?: ReactNode
  // Под именем устройства: например, своё состояние
  children?: ReactNode
}

// Кто я: кружок с аватаркой и точкой своего состояния, рядом имя и имя этого устройства. Стоит в шапке меню: она невысокая, чтобы меню помещалось в окно целиком
export function ViewerCard({ profile, avatar, children }: Props) {
  const name = profile === null ? '' : profile.name
  const unset = name === ''
  const photo = usePhoto(profile === null ? null : profile.avatar)
  return (
    <div className={s.root}>
      {avatar ?? <Avatar seed={profile === null ? null : profile.address} name={name} size={56} photo={photo} state={profile === null ? null : profile.state} />}
      <div className={s.text}>
        <Text as="div" size="xl" tone={unset ? 'muted' : 'default'} weight={unset ? 'normal' : 'bold'} data-testid="my-name" data-name={name}>
          {unset ? t('Имя не задано') : name}
        </Text>
        <Text as="div" tone="muted" data-testid="my-device" title={t('Имя этого устройства')}>
          {profile === null ? '' : profile.deviceName}
        </Text>
        {children}
      </div>
    </div>
  )
}
