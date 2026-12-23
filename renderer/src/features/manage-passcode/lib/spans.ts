import { t } from '@/shared/lang'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

// Срок автоблокировки словами
export function formatAutoLock(ms: number): string {
  if (ms === 0) return t('Никогда')
  if (ms < HOUR) return t('Через {count} мин', { count: ms / MINUTE })
  return t('Через {count} ч', { count: ms / HOUR })
}
