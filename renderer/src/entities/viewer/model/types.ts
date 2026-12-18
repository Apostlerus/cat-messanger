import { type AvatarRef, type PresenceState, type Revoke } from '@/shared/api'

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
  // Строка о себе; пустая — нет
  about: string
  // Своё состояние: в сети, нет на месте, много дел, не беспокоить
  state: PresenceState
  avatar: AvatarRef | null
  // Показывать ли собеседникам, когда был в сети. Кто не показывает своё, не видит и чужое
  showSeen: boolean
  // Сообщать ли, что чужие сообщения прочитаны. Кто не сообщает, не видит и того, кто прочитал его
  showReads: boolean
}
