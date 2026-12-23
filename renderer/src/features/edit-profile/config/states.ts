import { type PresenceState } from '@/shared/api'
import { t } from '@/shared/lang'

// Состояния по порядку. Названия без рода: «Отошёл» и «Занят» пришлось бы угадывать, он это или она
export const STATES: { id: PresenceState; title: string }[] = [
  { id: 'online', title: t('В сети') },
  { id: 'away', title: t('Нет на месте') },
  { id: 'busy', title: t('Много дел') },
  { id: 'dnd', title: t('Не беспокоить') }
]
