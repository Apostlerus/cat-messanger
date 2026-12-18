import { type Repeat, type Snooze } from '@/entities/message'

// Повтор напоминания: в списке выбора и на карточке
export const REPEATS: { id: Repeat; choice: string; text: string }[] = [
  { id: 'none', choice: 'Не повторять', text: '' },
  { id: 'day', choice: 'Каждый день', text: 'каждый день' },
  { id: 'week', choice: 'Каждую неделю', text: 'каждую неделю' },
  { id: 'month', choice: 'Каждый месяц', text: 'каждый месяц' },
  { id: 'year', choice: 'Каждый год', text: 'каждый год' }
]

export const SNOOZES: { id: Snooze; label: string }[] = [
  { id: '10m', label: 'На 10 минут' },
  { id: '1h', label: 'На час' },
  { id: 'tomorrow', label: 'До завтрашнего утра' }
]

// Как в core/cards.js
export const MAX_ITEMS = 100
export const MAX_TITLE = 200
export const MAX_ITEM = 500
export const MAX_REMIND = 2000
export const MAX_LOGIN = 200
export const MAX_PASSWORD = 1000
export const MAX_SITE = 500
export const MAX_NOTE = 4000
