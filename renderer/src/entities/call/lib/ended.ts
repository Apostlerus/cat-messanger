import { formatTime } from '@/shared/lib'
import { type CallInfo } from '../model/types'

// Чем кончился звонок, словами
export function callEnded(call: CallInfo): string {
  switch (call.reason) {
    case 'declined':
      return 'Собеседник отклонил звонок'
    case 'busy':
      return 'Собеседник уже разговаривает'
    case 'no-answer':
      return 'Собеседник не ответил'
    case 'offline':
      return 'Собеседника нет в сети'
    case 'missed':
      return (call.video ? 'Пропущенный видеозвонок, ' : 'Пропущенный звонок, ') + formatTime(call.at)
    case 'failed':
      return 'Не удалось соединиться напрямую'
    case 'lost':
      return 'Связь оборвалась'
    default:
      return 'Звонок окончен'
  }
}
