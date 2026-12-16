import { request, screenRequest } from '@/shared/api'
import { type CallInfo, type CallSignal, type GoingCall, type Reach, type RoomReach, type ScreenSource } from '../model/types'

// Нынешний звонок. null — никто не звонит
export const fetchCall = () => request<CallInfo | null>('call.state')

// Позвонить собеседнику этого чата, голосом или с видео
export const startCall = (chatId: string, video: boolean) => request<CallInfo>('call.start', { id: chatId, video })

export const acceptCall = (call: string) => request<CallInfo>('call.accept', { call })

// Отказаться, отменить или положить трубку — смотря на каком шаге звонок.
// reason: failed — звук не пошёл, lost — связь оборвалась
export const endCall = (call: string, reason: 'hangup' | 'failed' | 'lost' = 'hangup') => request<null>('call.end', { call, reason })

// Собрать групповой звонок или позвать людей этих чатов в тот, что уже идёт. Разговор вдвоём станет групповым
export const gatherCall = (chats: string[]) => request<CallInfo>('call.gather', { chats })

// Убрать одного из группового звонка, который собрали мы. removed — так решил организатор, вернуться нельзя;
// failed и lost — звук не пошёл или пропал, человек может войти снова
export const releaseMember = (call: string, member: number, reason: 'removed' | 'failed' | 'lost') =>
  request<null>('call.end', { call, reason, member })

// Войти в групповой звонок, который идёт без нас
export const joinCall = (call: string) => request<CallInfo>('call.join', { call })

export const fetchGoing = () => request<GoingCall[]>('call.going')

// Позвонить из группы: людей с этими адресами зовём, остальные видят в группе, что звонок идёт. Если он уже идёт,
// входим в него; если его держим мы — зовём в него ещё
export const callRoom = (roomId: string, people: string[]) => request<CallInfo>('call.room', { id: roomId, people })

// Кого из группы можно позвать
export const fetchRoomReach = (roomId: string) => request<RoomReach[]>('call.roomReach', { id: roomId })

// Кого из собеседников можно позвать. Тех, с кем чат ещё не готов, в ответе нет
export const fetchReach = () => request<Reach[]>('call.reach')

// Сообщение окну собеседника. В групповом звонке member — кому из участников, если собрали его мы.
// latest — важно только последнее такое сообщение: без связи прежние копиться не будут
export const sendSignal = (call: string, data: CallSignal, { member = 0, latest = false } = {}) =>
  request<null>('call.signal', { call, data, member, latest })

// Экраны и окна, которые можно показать собеседнику. Только во время звонка
export const fetchScreenSources = () => screenRequest<ScreenSource[]>('sources')

// Человек выбрал, что показать. Сразу после этого и только один раз странице дадут снять этот экран или окно
export const chooseScreenSource = (id: string) => screenRequest<{ name: string }>('choose', { id })
