import { request } from '@/shared/api'
import { type Profile } from '../model/types'

export const fetchProfile = () => request<Profile>('profile')

// Своё имя: его увидят собеседники. Пустое снимает прежнее
export const renameSelf = (name: string) => request<null>('profile.rename', { name })

// Сколько устройств сейчас на связи: собеседников и своих
export const fetchPeers = () => request<{ count: number }>('peers')
