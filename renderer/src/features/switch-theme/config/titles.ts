import { t } from '@/shared/lang'
import { type ThemeChoice } from '@/shared/ui'

// Темы в том порядке, в каком они стоят в меню, и их названия
export const CHOICES: { id: ThemeChoice; title: string }[] = [
  { id: 'system', title: t('Как в системе') },
  { id: 'light', title: t('Светлая') },
  { id: 'dark', title: t('Тёмная') },
  { id: 'manul', title: t('Манул') },
  { id: 'busya', title: t('Буся') }
]

export const titleOf = (choice: ThemeChoice) => CHOICES.find((item) => item.id === choice)?.title ?? ''
