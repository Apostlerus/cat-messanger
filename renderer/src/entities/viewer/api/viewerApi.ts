import { request, type PresenceState } from '@/shared/api'
import { type Profile } from '../model/types'

export const fetchProfile = () => request<Profile>('profile')

// Своё имя: его увидят собеседники. Пустое снимает прежнее
export const renameSelf = (name: string) => request<null>('profile.rename', { name })

// О себе, состояние, показывать ли время в сети. Чего нет в запросе, то не меняется. Ответ — профиль после правки
export const updateProfile = (change: { about?: string; state?: PresenceState; showSeen?: boolean; showReads?: boolean }) => request<unknown>('profile.update', change)

// Аватарка: картинка строкой base64. crop — квадрат, который показывать (у анимации); null — показывать всю
export interface AvatarUpload {
  data: string
  mime: string
  width: number
  height: number
  crop: { x: number; y: number; side: number } | null
}
export const uploadAvatar = (avatar: AvatarUpload) => request<unknown>('profile.avatar', avatar)
export const clearAvatar = () => request<unknown>('profile.avatarClear')

// Сколько устройств сейчас на связи: собеседников и своих
export const fetchPeers = () => request<{ count: number }>('peers')
