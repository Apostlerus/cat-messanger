// Что значат отметки у своего сообщения. В группе ✓✓ говорит о другом, чем в чате на двоих
import { t } from '@/shared/lang'
import { formatMoment } from '@/shared/lib'
import { type FeedEntry } from '../model/types'

const TICKS = {
  pair: {
    sent: t('Отправлено. Дойдёт само, когда собеседник окажется в сети: повторять не нужно'),
    fixed: t('Сообщение уже на большинстве устройств чата: оно дойдёт, даже если это устройство выключить')
  },
  group: {
    sent: t('Сообщения пока нет ни у кого, кроме вас: дойдёт, когда в сети окажется кто-нибудь из группы'),
    fixed: t('Сообщение есть хотя бы у одного участника: до остальных оно дойдёт и без вас')
  }
}

// Словами о своём сообщении: дошло ли, прочитано ли. На компьютере это подсказка у галочек, на телефоне — строка в меню.
// Кто именно прочитал в группе, говорит меню сообщения
export function deliveryText(entry: FeedEntry, group: boolean): string {
  const { read } = entry
  if (read === null) return TICKS[group ? 'group' : 'pair'][entry.fixed ? 'fixed' : 'sent']
  if (group) return t('Прочитали: {count}. Кто именно — в меню сообщения', { count: read.count })
  return read.at === null ? t('Прочитано') : t('Прочитано: {moment}', { moment: formatMoment(read.at) })
}
