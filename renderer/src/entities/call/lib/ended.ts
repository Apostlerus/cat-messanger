import { t } from '@/shared/lang'
import { formatTime } from '@/shared/lib'
import { type CallInfo } from '../model/types'

// Чем кончился звонок, словами
export function callEnded(call: CallInfo): string {
  switch (call.reason) {
    case 'declined':
      return t('Собеседник отклонил звонок')
    case 'busy':
      return t('Собеседник уже разговаривает')
    case 'no-answer':
      return t('Собеседник не ответил')
    case 'offline':
      return t('Собеседника нет в сети')
    case 'missed':
      return (call.group === null ? (call.video ? t('Пропущенный видеозвонок, ') : t('Пропущенный звонок, ')) : call.group.room ? t('Пропущенный звонок в группе, ') : t('Пропущенный групповой звонок, ')) + formatTime(call.at)
    case 'failed':
      return t('Не удалось соединиться напрямую')
    case 'lost':
      return t('Связь оборвалась')
    case 'nobody':
      return t('Никто не ответил')
    case 'removed':
      return t('Вас убрали из звонка')
    case 'full':
      return t('В этом звонке уже нет мест')
    default:
      return t('Звонок окончен')
  }
}
