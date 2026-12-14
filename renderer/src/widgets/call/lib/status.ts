import { type CallSessionState } from '@/features/call'
import { callEnded } from '@/entities/call'
import { formatDuration } from '@/shared/lib'

// Что происходит со звонком, одной строкой
export function callStatus({ call, opening, line, since, lasted, camera }: CallSessionState, now: number): string {
  const switching = camera.opening ? 'Включаем камеру…' : 'Включаем микрофон…'
  if (call === null) return opening ? switching : 'Позвонить не получилось'
  const { group } = call
  switch (call.stage) {
    case 'incoming':
      if (opening) return switching
      if (group !== null) return 'Зовёт в групповой звонок'
      return call.video ? 'Звонит вам с видео' : 'Звонит вам'
    case 'calling':
      return group !== null ? 'Ищем людей в сети…' : 'Ищем собеседника в сети…'
    case 'ringing':
      return 'Ждём ответа…'
    case 'ended':
      return callEnded(call) + (lasted === null ? '' : ', ' + formatDuration(lasted))
    default:
      if (group !== null && group.host && group.members.every(({ me, stage }) => me || stage === 'ended')) return 'Никого нет, ждём, что вернутся…'
      if (line === 'lost') return 'Связь пропала, восстанавливаем…'
      return since === null ? 'Соединяемся…' : formatDuration(now - since)
  }
}
