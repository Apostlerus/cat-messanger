import { type ThemeChoice } from '@/shared/ui'

// Темы в том порядке, в каком они стоят в меню, и их названия
export const CHOICES: { id: ThemeChoice; title: string }[] = [
  { id: 'system', title: 'Как в Windows' },
  { id: 'light', title: 'Светлая' },
  { id: 'dark', title: 'Тёмная' },
  { id: 'manul', title: 'Манул' },
  { id: 'busya', title: 'Буся' }
]

export const titleOf = (choice: ThemeChoice) => CHOICES.find((item) => item.id === choice)?.title ?? ''
