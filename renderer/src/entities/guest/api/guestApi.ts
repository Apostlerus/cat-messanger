import { request } from '@/shared/api'
import { type GuestsState } from '../model/types'

export const fetchGuests = () => request<GuestsState>('guests')

// Завести приглашение в Kot; включённое уже есть — вернётся оно же
export const makeKotInvite = () => request<string>('guests.invite')

// Отключить приглашение: просьбы без ответа пропадут
export const stopKotInvite = () => request<null>('guests.stop')

// Принять гостя: заводится обычный чат, и гость входит в него сам
export const acceptGuest = (address: string) => request<{ id: string }>('guests.accept', { address })

export const declineGuest = (address: string) => request<null>('guests.decline', { address })

// Убрать свою просьбу о чате с этим человеком
export const cancelAsk = (address: string) => request<null>('guests.cancel', { address })
