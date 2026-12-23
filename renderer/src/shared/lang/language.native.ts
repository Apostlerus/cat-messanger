// То же на телефоне (mobile): язык окну говорит Kotlin, и window.bridge для этого ещё рано
import { language, saveLanguage } from '~/shared/native/language'
import { type Language, type LanguageChoice } from './types'

const { now, choice } = language()

export const LANG: Language = now
export const LANGUAGE_CHOICE: LanguageChoice = choice
export const LOCALE = LANG === 'ru' ? 'ru-RU' : 'en-GB'
export const chooseLanguage = (next: LanguageChoice): Promise<void> => saveLanguage(next)
