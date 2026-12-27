import { t } from '@/shared/lang'
import { formatMoment } from '@/shared/lib'
import { type KeptFrom } from '../model/types'

// Откуда сообщение сохранено: «Анна · 12 декабря, 14:05», «Анна, группа «Дача» · …»
export function fromText(from: KeptFrom) {
  const who = from.mine ? t('Вы') : from.who
  const place = from.group ? t(', группа «{chat}»', { chat: from.chat }) : from.mine ? t(', чат: {chat}', { chat: from.chat }) : ''
  return who + place + ' · ' + formatMoment(from.ts)
}
