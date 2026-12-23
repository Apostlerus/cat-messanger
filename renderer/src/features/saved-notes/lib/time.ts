// Время напоминания: поле выбора времени понимает его строкой «2026-12-18T09:00» по местным часам

import { t } from '@/shared/lang'

const two = (n: number) => String(n).padStart(2, '0')

export function toField(ms: number): string {
  const d = new Date(ms)
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + 'T' + two(d.getHours()) + ':' + two(d.getMinutes())
}

// null — время не выбрано или набрано не до конца
export function fromField(value: string): number | null {
  const ms = new Date(value).getTime()
  return value === '' || Number.isNaN(ms) ? null : ms
}

function at(now: number, days: number, hour: number) {
  const d = new Date(now)
  d.setDate(d.getDate() + days)
  d.setHours(hour, 0, 0, 0)
  return d.getTime()
}

// С чего начать: ближайший ровный час, до которого не меньше часа
export function firstGuess(now = Date.now()) {
  const d = new Date(now)
  d.setHours(d.getHours() + (d.getMinutes() > 0 ? 2 : 1), 0, 0, 0)
  return d.getTime()
}

// Готовые варианты одной кнопкой. «Сегодня в 19:00» есть, пока этот час не наступил
export function quickTimes(now = Date.now()): { id: string; label: string; at: number }[] {
  const evening = at(now, 0, 19)
  return [
    { id: 'hour', label: t('Через час'), at: Math.ceil((now + 60 * 60 * 1000) / 60000) * 60000 },
    ...(evening > now ? [{ id: 'evening', label: t('Сегодня в 19:00'), at: evening }] : []),
    { id: 'morning', label: t('Завтра в 9:00'), at: at(now, 1, 9) },
    { id: 'week', label: t('Через неделю в 9:00'), at: at(now, 7, 9) }
  ]
}
