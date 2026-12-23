import { type Repeat, type Snooze } from '@/entities/message'
import { t } from '@/shared/lang'

// Повтор напоминания: в списке выбора и на карточке
export const REPEATS: { id: Repeat; choice: string; text: string }[] = [
  { id: 'none', choice: t('Не повторять'), text: '' },
  { id: 'day', choice: t('Каждый день'), text: t('каждый день') },
  { id: 'week', choice: t('Каждую неделю'), text: t('каждую неделю') },
  { id: 'month', choice: t('Каждый месяц'), text: t('каждый месяц') },
  { id: 'year', choice: t('Каждый год'), text: t('каждый год') }
]

export const SNOOZES: { id: Snooze; label: string }[] = [
  { id: '10m', label: t('На 10 минут') },
  { id: '1h', label: t('На час') },
  { id: 'tomorrow', label: t('До завтрашнего утра') }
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
