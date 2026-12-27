import { type ReactNode } from 'react'
import { t } from '@/shared/lang'
import { formatSeen } from '@/shared/lib'
import { Badge, Card, Text } from '@/shared/ui'
import { deviceNotes, revokeNotes, revokeSteps } from '../lib/notes'
import { isAccepted, revokeSettled } from '../lib/state'
import { type DeviceInfo, type DeviceState } from '../model/types'
import s from './DeviceCard.module.css'

interface Props {
  device: DeviceInfo
  // Порог молчания, мс
  silentAfter: number
  // Что с устройством можно сделать: кнопки и формы под сведениями о нём
  children?: ReactNode
}

// Где отзыв ещё не доведён до конца, строка выделена: там устройство пока может читать
const tone = (state: DeviceState) => (revokeSettled(state) ? 'muted' : 'warning')

// Одно своё устройство: имя, когда было в сети, принято ли оно везде и как идёт его отзыв
export function DeviceCard({ device, silentAfter, children }: Props) {
  return (
    <Card
      tone={device.silent ? 'warning' : 'default'}
      className={s.root}
      data-testid="device-item"
      data-device={device.device}
      data-current={device.current}
      data-silent={device.silent}
      data-account={device.account}
      data-accepted={isAccepted(device)}
      data-revoke={device.revoke ?? 'none'}
    >
      <div className={s.head}>
        <Text as="span" weight="bold" className={s.name} data-testid="device-name">
          {device.name}
        </Text>
        {device.current && <Badge>{t('это устройство')}</Badge>}
        {device.revoke === 'done' && <Badge tone="neutral">{t('отозвано')}</Badge>}
        {device.revoke === 'pending' && <Badge tone="warning">{t('отзыв ещё не во всех чатах')}</Badge>}
      </div>
      <Text as="div" tone="muted" className={s.line} data-testid="device-seen">
        {t('{seen} · ключ {key}', { seen: device.current ? t('в сети сейчас') : formatSeen(device.seen), key: device.device.slice(0, 8) })}
      </Text>

      {deviceNotes(device, silentAfter).map(({ kind, text }) => (
        <Text key={kind} tone={kind === 'silent' ? 'warning' : 'muted'} size={kind === 'silent' ? 's' : undefined} className={kind === 'silent' ? s.note : s.line} data-testid={'device-' + kind}>
          {text}
        </Text>
      ))}

      {device.revoke !== null && (
        <div className={s.status} data-testid="device-status" data-state={device.revoke}>
          {revokeNotes(device).map(({ kind, text }) => (
            <p key={kind} data-testid={kind === 'groups' ? 'device-groups' : undefined}>
              {text}
            </p>
          ))}
          <ul>
            {revokeSteps(device).map(({ id, state, text }) => (
              <Text as="li" tone={tone(state)} size="s" key={id} data-testid={id === null ? 'device-account' : 'device-chat'} data-state={state}>
                {text}
              </Text>
            ))}
          </ul>
        </div>
      )}

      {children}
    </Card>
  )
}
