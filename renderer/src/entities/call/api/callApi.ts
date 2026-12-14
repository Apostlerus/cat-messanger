import { request } from '@/shared/api'
import { type CallInfo, type CallSignal } from '../model/types'

// Нынешний звонок. null — никто не звонит
export const fetchCall = () => request<CallInfo | null>('call.state')

// Позвонить собеседнику этого чата, голосом или с видео
export const startCall = (chatId: string, video: boolean) => request<CallInfo>('call.start', { id: chatId, video })

export const acceptCall = (call: string) => request<CallInfo>('call.accept', { call })

// Отказаться, отменить или положить трубку — смотря на каком шаге звонок.
// reason: failed — звук не пошёл, lost — связь оборвалась
export const endCall = (call: string, reason: 'hangup' | 'failed' | 'lost' = 'hangup') => request<null>('call.end', { call, reason })

// Сообщение окну собеседника
export const sendSignal = (call: string, data: CallSignal) => request<null>('call.signal', { call, data })
