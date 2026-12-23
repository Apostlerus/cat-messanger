import { t, type LanguageChoice } from '@/shared/lang'

// Языки называют себя сами: свой человек найдёт, даже если остальные надписи прочесть не может
export const LANGUAGES: { id: LanguageChoice; title: string }[] = [
  { id: 'system', title: t('Как в системе') },
  { id: 'ru', title: 'Русский' },
  { id: 'en', title: 'English' }
]

export const LANGUAGE_HINT = t('Надписи, уведомления и заметки о выпусках. Сообщения Kot не переводит')
