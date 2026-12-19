// Всё, кроме внешнего вида. Отсюда срез берёт окно для телефона (mobile): внешний вид у него свой
export { type DeviceInfo, type DeviceList, type DeviceState } from './model/types'
export { attestDevice, fetchDevices, renameDevice, revokeDevice } from './api/deviceApi'
export { connectedThrough, currentDevice, isAccepted, silentDevices } from './lib/state'
