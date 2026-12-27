import { type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { deviceNotes, revokeNotes, revokeSettled, revokeSteps, type DeviceInfo } from '@/entities/device'
import { t } from '@/shared/lang'
import { formatSeen } from '@/shared/lib'
import { Badge, radius, Text, useColors } from '~/shared/ui'

interface Props {
  device: DeviceInfo
  // Порог молчания, мс
  silentAfter: number
  // Что с устройством можно сделать
  children?: ReactNode
}

// Одно своё устройство: имя, когда было в сети, принято ли оно везде и как идёт его отзыв
export function DeviceCard({ device, silentAfter, children }: Props) {
  const c = useColors()
  return (
    <View testID="device" style={[s.card, { borderColor: device.silent ? c.warning : c.border }]}>
      <View style={s.head}>
        <Text weight="bold" testID="device-name">
          {device.name}
        </Text>
        {device.current && <Badge>{t('это устройство')}</Badge>}
        {device.revoke === 'done' && <Badge tone="neutral">{t('отозвано')}</Badge>}
        {device.revoke === 'pending' && <Badge tone="warning">{t('отзыв ещё не во всех чатах')}</Badge>}
      </View>
      <Text size="s" tone="muted" testID="device-seen">
        {t('{seen} · ключ {key}', { seen: device.current ? t('в сети сейчас') : formatSeen(device.seen), key: device.device.slice(0, 8) })}
      </Text>
      {deviceNotes(device, silentAfter).map(({ kind, text }) => (
        <Text key={kind} size="s" tone={kind === 'silent' ? 'warning' : 'muted'} testID={'device-' + kind} style={s.note}>
          {text}
        </Text>
      ))}
      {device.revoke !== null && (
        <View testID="device-status" style={s.note}>
          {revokeNotes(device).map(({ kind, text }) => (
            <Text key={kind} size="s">
              {text}
            </Text>
          ))}
          {/* Где отзыв ещё не доведён до конца, строка выделена: там устройство пока может читать */}
          {revokeSteps(device).map(({ id, state, text }) => (
            <Text key={id} size="s" tone={revokeSettled(state) ? 'muted' : 'warning'} testID="device-step">
              {'• ' + text}
            </Text>
          ))}
        </View>
      )}
      {children}
    </View>
  )
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.l, padding: 14, gap: 2, marginTop: 12 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  note: { marginTop: 6, gap: 6 }
})
