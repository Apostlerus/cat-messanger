import { type CallSessionState } from '@/features/call'
import { callEnded } from '@/entities/call'
import { formatDuration } from '@/shared/lib'

// Что происходит со звонком, одной строкой
export function callStatus({ call, opening, line, since, lasted, camera }: CallSessionState, now: number): string {
  const switching = camera.opening ? 'Включаем камеру…' : 'Включаем микрофон…'
  if (call === null) return opening ? switching : 'Позвонить не получилось'
  switch (call.stage) {
    case 'incoming':
      if (opening) return switching
      return call.video ? 'Звонит вам с видео' : 'Звонит вам'
    case 'calling':
      return 'Ищем собеседника в сети…'
    case 'ringing':
      return 'Ждём ответа…'
    case 'ended':
      return callEnded(call) + (lasted === null ? '' : ', ' + formatDuration(lasted))
    default:
      if (line === 'lost') return 'Связь пропала, восстанавливаем…'
      return since === null ? 'Соединяемся…' : formatDuration(now - since)
  }
}
