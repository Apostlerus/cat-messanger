import { request } from '@/shared/api'
import { type DeviceList } from '../model/types'

export const fetchDevices = () => request<DeviceList>('devices.list')

// Ответ на запрос нового устройства: с ним оно получает личность
export const attestDevice = (pairRequest: string) => request<string>('devices.attest', { request: pairRequest })

// device — открытый ключ отзываемого устройства
export const revokeDevice = (device: string) => request<null>('devices.revoke', { device })

// Имя этого устройства: его видят только свои устройства
export const renameDevice = (name: string) => request<null>('devices.rename', { name })
