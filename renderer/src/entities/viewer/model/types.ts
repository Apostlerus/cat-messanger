import { type Revoke } from '@/shared/api'

// Тот, кто сидит за этим устройством: его личность и само устройство
export interface Profile {
  address: string
  identity: string
  device: string
  // Как человек называет себя перед собеседниками; пустая строка — никак
  name: string
  deviceName: string
  // Получена ли личная база. false бывает только у подключённого устройства, пока оно не встретилось
  // в сети с другим своим устройством: до этого у него нет ни чатов, ни списка устройств
  accountReady: boolean
  // Отозвано ли это устройство
  revoked: Revoke
}
