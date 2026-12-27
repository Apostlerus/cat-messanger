import { AttestDevice } from '@/features/attest-device'
import { RenameDevice } from '@/features/rename-device'
import { RevokeDevice } from '@/features/revoke-device'
import { connectedThrough, DeviceCard, listNotes, manageable, type DeviceList } from '@/entities/device'
import { t } from '@/shared/lang'
import { Text } from '@/shared/ui'
import s from './DevicesSection.module.css'

interface Props {
  // null — список ещё не прочитан
  list: DeviceList | null
}

// «Мои устройства»: все устройства с этой личностью и то, что с ними можно сделать. Раздел окна настроек
export function DevicesSection({ list }: Props) {
  const active = list !== null && manageable(list)

  return (
    <>
      {list === null ? (
        <Text tone="muted">{t('Загружаем…')}</Text>
      ) : (
        <div data-testid="devices" data-count={list.devices.length}>
          <Text tone="muted">
            {t('Устройства с вашей личностью. У всех один адрес и одни чаты. Порядок сообщений в чате закрепляют все устройства его участников, поэтому заброшенное устройство лучше отозвать.')}
          </Text>
          {listNotes(list).map(({ kind, text }) => (
            <Text key={kind} tone="warning" size="s" className={s.note} data-testid={'devices-' + kind}>
              {text}
            </Text>
          ))}
          {list.devices.map((device) => (
            <DeviceCard key={device.device} device={device} silentAfter={list.silentAfter}>
              {/* Своё имя меняет только само устройство; отзывают — другие, и только с неотозванного */}
              {active && device.current && <RenameDevice device={device} />}
              {active && !device.current && device.revoke === null && (
                <RevokeDevice device={device} connected={connectedThrough(list, device)} />
              )}
            </DeviceCard>
          ))}
          {active && <AttestDevice />}
        </div>
      )}
    </>
  )
}
