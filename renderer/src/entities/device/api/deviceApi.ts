import { request } from '@/shared/api'
import { type DeviceList } from '../model/types'

export const fetchDevices = () => request<DeviceList>('devices.list')

// Ответ на запрос нового устройства: с ним оно получает личность
export const attestDevice = (pairRequest: string) => request<string>('devices.attest', { request: pairRequest })

// device — открытый ключ отзываемого устройства. own и others — устройства, подключённые через него:
// какие человек назвал своими (останутся) и какие нет (будут отозваны вместе с ним)
export const revokeDevice = (device: string, own: string[], others: string[]) =>
  request<null>('devices.revoke', { device, own, others })

// Имя этого устройства: его видят только свои устройства
export const renameDevice = (name: string) => request<null>('devices.rename', { name })
