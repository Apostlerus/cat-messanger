import { type CallSessionState } from '@/features/call'
import { callEnded } from '@/entities/call'
import { t } from '@/shared/lang'
import { formatDuration } from '@/shared/lib'

// Что происходит со звонком, одной строкой
export function callStatus({ call, opening, line, since, lasted, camera }: CallSessionState, now: number): string {
  const switching = camera.opening ? t('Включаем камеру…') : t('Включаем микрофон…')
  if (call === null) return opening ? switching : t('Позвонить не получилось')
  const { group } = call
  switch (call.stage) {
    case 'incoming':
      if (opening) return switching
      if (group !== null) return t('Зовёт в групповой звонок')
      return call.video ? t('Звонит вам с видео') : t('Звонит вам')
    case 'calling':
      return group !== null ? t('Ищем людей в сети…') : t('Ищем собеседника в сети…')
    case 'ringing':
      return t('Ждём ответа…')
    case 'ended':
      return callEnded(call) + (lasted === null ? '' : ', ' + formatDuration(lasted))
    default:
      if (group !== null && group.host && group.members.every(({ me, stage }) => me || stage === 'ended')) return t('Никого нет, ждём, что вернутся…')
      if (line === 'lost') return t('Связь пропала, восстанавливаем…')
      return since === null ? t('Соединяемся…') : formatDuration(now - since)
  }
}
