import { type Revoke } from '@/shared/api'

// Состояние устройства в списке своих устройств или в чате:
//   absent    не входило
//   joining   вошло, вход ещё не закреплён
//   active    вошло, вход закреплён
//   revoking  отозвано, но прежний ключ ещё в ходу: новое устройство пока может прочесть
//   revoked   отозвано, нового не прочтёт
//   waiting   ключ сменился, а устройство нового ещё не получило
export type DeviceState = 'absent' | 'joining' | 'active' | 'revoking' | 'revoked' | 'waiting'

export interface DeviceInfo {
  // Открытый ключ устройства
  device: string
  name: string
  // Это устройство
  current: boolean
  // Когда устройство последний раз отмечалось в сети; null — ещё ни разу
  seen: number | null
  // Давно молчит: отметка старше порога
  silent: boolean
  // Состояние в личной базе (списке устройств) и в каждом чате
  account: DeviceState
  // Через какие устройства подключено: от первого до того, что выдало справку. У первого список пуст;
  // null — неизвестно
  via: string[] | null
  // name — имя собеседника (подпись или как он называет себя), у группы — её название; пустая строка — имени нет
  chats: { id: string; group: boolean; peer: string | null; name: string; state: DeviceState }[]
  // Итог отзыва по всем базам
  revoke: Revoke
}

export interface DeviceList {
  // Порог молчания, мс
  silentAfter: number
  // Это устройство само долго не включали: его сведения могли устареть, напоминания придержаны
  quiet: boolean
  // Личная база ещё не получена от другого своего устройства: список пуст не потому, что устройств нет
  accountReady: boolean
  // Ключ личной базы сменился, а новая ещё не получена: этот список прежний, и менять его нельзя
  moving: boolean
  devices: DeviceInfo[]
}
