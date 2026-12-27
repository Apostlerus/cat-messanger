import { t } from '@/shared/lang'
import { type DeviceInfo, type DeviceList, type DeviceState } from '../model/types'

// Как состояние отозванного устройства в списке устройств или в чате называется для человека
export function revokeLabel(state: DeviceState): string {
  if (state === 'revoked') return t('отозвано')
  if (state === 'revoking') return t('ждёт смены ключа: новые сообщения устройство ещё может прочесть')
  if (state === 'absent') return t('устройство сюда не входило')
  return t('отзыв ещё не записан')
}

// Сделано ли здесь всё, что нужно для отзыва: ключ сменён у всех или устройства здесь и не было.
// Иначе новое оно ещё может прочесть
export const revokeSettled = (state: DeviceState) => state === 'revoked' || state === 'absent'

// Принято ли устройство везде: в списке устройств и в каждом чате
export const isAccepted = (device: DeviceInfo) => device.account === 'active' && device.chats.every((chat) => chat.state === 'active')

// Свои устройства, которые давно молчат и ещё не отозваны: о них напоминаем
export const silentDevices = (list: DeviceList | null) =>
  list === null ? [] : list.devices.filter((device) => device.silent && device.revoke === null)

// Это устройство в списке своих. null — списка ещё нет
export const currentDevice = (list: DeviceList | null) => (list === null ? null : (list.devices.find((device) => device.current) ?? null))

// Можно ли отсюда подключать, отзывать и переименовывать. С отозванного устройства нельзя, и с отставшего тоже: его
// список прежний
export function manageable(list: DeviceList): boolean {
  const mine = currentDevice(list)
  return mine !== null && mine.revoke === null && !list.moving
}

// Другие свои устройства, подключённые через это: сразу или по цепочке. Если через него подключал вор,
// среди них есть чужое. Устройство, о котором неизвестно, через кого оно подключено, тоже сюда входит.
// Тот же отбор делает ядро (dependents в core/keyring.js) и без ответа о каждом отзыв не примет
export const connectedThrough = (list: DeviceList, device: DeviceInfo) =>
  list.devices.filter(
    (other) =>
      !other.current && other.device !== device.device && other.revoke === null && (other.via === null || other.via.includes(device.device))
  )
