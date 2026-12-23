import { type GoingCall } from '@/entities/call'
import { allowCamera, allowMicrophone, callRequest } from '~/shared/native'
import { type PhoneCall, type Route } from '../model/types'

export const fetchTalk = () => callRequest<PhoneCall>('state')

// Перед звонком Android спрашивает человека о микрофоне, а для видео и о камере. Отказ объяснит сам экран звонка:
// без микрофона ядро звонка не начнёт
async function permits(video: boolean) {
  if (await allowMicrophone()) if (video) await allowCamera()
}

export async function startTalk(chatId: string, video: boolean) {
  await permits(video)
  await callRequest('start', { chatId, video })
}

export async function acceptTalk(video: boolean) {
  await permits(video)
  await callRequest('accept', { video })
}

// Собрать групповой звонок или позвать в тот, что идёт
export async function gatherTalk(chats: string[]) {
  await permits(false)
  await callRequest('gather', { chats })
}

// Позвонить из группы или позвать в её звонок ещё людей
export async function roomTalk(chatId: string, people: string[]) {
  await permits(false)
  await callRequest('room', { chatId, people })
}

export async function joinTalk({ call, chatId }: GoingCall) {
  await permits(false)
  await callRequest('join', { call, chatId })
}

export async function toggleCamera(on: boolean) {
  if (!on) await allowCamera()
  await callRequest('camera')
}

// Положить трубку, отменить или отклонить
export const endTalk = () => callRequest('end')
// Убрать итог с экрана
export const dismissTalk = () => callRequest('dismiss')
export const toggleMute = () => callRequest('mute')
export const flipCamera = () => callRequest('flip')
export const chooseRoute = (to: Route) => callRequest('route', { to })
export const removeMember = (member: number) => callRequest('remove', { member })
export const callAgain = (member: number) => callRequest('again', { member })
// Больше не предлагать войти в этот звонок
export const declineOffer = () => callRequest('decline')
