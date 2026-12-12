const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

// Срок автоблокировки словами
export function formatAutoLock(ms: number): string {
  if (ms === 0) return 'Никогда'
  if (ms < HOUR) return 'Через ' + ms / MINUTE + ' мин'
  return 'Через ' + ms / HOUR + ' ч'
}
