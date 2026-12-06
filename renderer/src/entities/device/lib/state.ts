import { type DeviceInfo, type DeviceList, type DeviceState } from '../model/types'

// Как состояние отозванного устройства в одной базе называется для человека
export function revokeLabel(state: DeviceState): string {
  if (state === 'revoked') return 'отозвано'
  if (state === 'revoking') return 'ждёт подтверждения: устройство ещё может писать'
  if (state === 'absent') return 'устройство сюда не входило'
  return 'отзыв ещё не записан: устройство может писать'
}

// Сделано ли в этой базе всё, что нужно для отзыва: устройство отозвано или его там и не было.
// Иначе оно там ещё может писать
export const revokeSettled = (state: DeviceState) => state === 'revoked' || state === 'absent'

// Принято ли устройство везде: в списке устройств и в каждом чате
export const isAccepted = (device: DeviceInfo) => device.account === 'active' && device.chats.every((chat) => chat.state === 'active')

// Свои устройства, которые давно молчат и ещё не отозваны: о них напоминаем
export const silentDevices = (list: DeviceList | null) =>
  list === null ? [] : list.devices.filter((device) => device.silent && device.revoke === null)

// Это устройство в списке своих. null — списка ещё нет
export const currentDevice = (list: DeviceList | null) => (list === null ? null : (list.devices.find((device) => device.current) ?? null))
