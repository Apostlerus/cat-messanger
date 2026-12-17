import { type PresenceState } from '@/shared/api'

// Состояния по порядку. Названия без рода: «Отошёл» и «Занят» пришлось бы угадывать, он это или она
export const STATES: { id: PresenceState; title: string }[] = [
  { id: 'online', title: 'В сети' },
  { id: 'away', title: 'Нет на месте' },
  { id: 'busy', title: 'Много дел' },
  { id: 'dnd', title: 'Не беспокоить' }
]
