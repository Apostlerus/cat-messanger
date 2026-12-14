import { AttestDevice } from '@/features/attest-device'
import { RenameDevice } from '@/features/rename-device'
import { RevokeDevice } from '@/features/revoke-device'
import { connectedThrough, currentDevice, DeviceCard, type DeviceList } from '@/entities/device'
import { Dialog, Text } from '@/shared/ui'
import s from './DevicesDialog.module.css'

interface Props {
  // null — список ещё не прочитан
  list: DeviceList | null
  onClose: () => void
}

// «Мои устройства»: все устройства с этой личностью и то, что с ними можно сделать
export function DevicesDialog({ list, onClose }: Props) {
  const mine = currentDevice(list)
  // С отозванного устройства другие не подключают и не отзывают. С отставшего тоже: его список прежний
  const active = list !== null && mine !== null && mine.revoke === null && !list.moving

  return (
    <Dialog title="Мои устройства" onClose={onClose} size="l">
      {list === null ? (
        <Text tone="muted">Загружаем…</Text>
      ) : (
        <div data-testid="devices" data-count={list.devices.length}>
          <Text tone="muted">
            Устройства с вашей личностью. У всех один адрес и одни чаты. Порядок сообщений в чате закрепляют все устройства
            его участников, поэтому заброшенное устройство лучше отозвать.
          </Text>
          {list.quiet && (
            <Text tone="warning" size="s" className={s.note} data-testid="devices-quiet">
              Это устройство само давно не включали: сведения о других могли устареть. О молчании других оно напомнит,
              когда побудет в сети.
            </Text>
          )}
          {!list.accountReady && (
            <Text tone="warning" size="s" className={s.note} data-testid="devices-waiting">
              Списка устройств здесь пока нет: это устройство ещё не получило его от другого вашего устройства. Он придёт,
              когда оба окажутся в сети. До этого подключать и отзывать устройства отсюда нельзя.
            </Text>
          )}
          {list.moving && (
            <Text tone="warning" size="s" className={s.note} data-testid="devices-moving">
              С другого вашего устройства сделали отзыв, и ключ этого списка сменился. Новый список придёт, когда то
              устройство окажется в сети. До этого здесь показан прежний, и менять в нём ничего нельзя.
            </Text>
          )}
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
    </Dialog>
  )
}
