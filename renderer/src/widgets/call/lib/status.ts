import { type VoiceCallState } from '@/features/voice-call'
import { callEnded } from '@/entities/call'
import { formatDuration } from '@/shared/lib'

// Что происходит со звонком, одной строкой
export function callStatus({ call, opening, line, since, lasted }: VoiceCallState, now: number): string {
  if (call === null) return opening ? 'Включаем микрофон…' : 'Позвонить не получилось'
  switch (call.stage) {
    case 'incoming':
      return opening ? 'Включаем микрофон…' : 'Звонит вам'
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
