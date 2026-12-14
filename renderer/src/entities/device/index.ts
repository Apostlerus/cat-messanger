// Своё устройство: одно из тех, на которых живёт личность. Каким оно приходит от ядра,
// принято ли оно в чаты, молчит ли и как идёт его отзыв
export { type DeviceInfo, type DeviceList, type DeviceState } from './model/types'
export { attestDevice, fetchDevices, renameDevice, revokeDevice } from './api/deviceApi'
export { connectedThrough, currentDevice, silentDevices } from './lib/state'
export { DeviceCard } from './ui/DeviceCard'
export { SilentDevicesNotice } from './ui/SilentDevicesNotice'
