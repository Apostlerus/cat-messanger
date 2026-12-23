import { type PresenceState } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatDay, formatTime } from '@/shared/lib'
import { type PeerProfile, type Person } from '../model/types'

// Состояния словами. «Отошёл» и «Занят» названы иначе, чтобы не угадывать, он это или она
export const STATE_TITLES: Record<PresenceState, string> = {
  online: t('в сети'),
  away: t('нет на месте'),
  busy: t('много дел'),
  dnd: t('не беспокоить')
}

const BUCKETS = {
  recent: t('в сети недавно'),
  week: t('в сети на этой неделе'),
  month: t('в сети в этом месяце'),
  long: t('давно не в сети')
}

// На связи ли человек словами: «в сети», «много дел», «в сети сегодня в 14:05», «в сети недавно».
// Без «минуты назад»: строка не обновляется сама, и минуты в ней быстро стали бы неправдой
export function presenceText(p: PeerProfile, now = Date.now()): string {
  if (p.online) return STATE_TITLES[p.state ?? 'online']
  if (p.seen !== null) {
    const day = formatDay(p.seen, now)
    return t('в сети {day}{time}', { day, time: day === t('сегодня') || day === t('вчера') ? t(' в {time}', { time: formatTime(p.seen) }) : '' })
  }
  if (p.seenBucket !== null) return BUCKETS[p.seenBucket]
  return t('не в сети')
}

// То же об участнике группы. null — о нём этого не знаем (приглашённый, сборка ядра до 0.16.0)
export function personPresence(person: Person, now = Date.now()): string | null {
  if (person.online === undefined) return null
  return presenceText(
    { avatar: person.avatar ?? null, online: person.online, state: person.presence ?? null, about: person.about ?? '', seen: person.seen ?? null, seenBucket: person.seenBucket ?? null },
    now
  )
}
