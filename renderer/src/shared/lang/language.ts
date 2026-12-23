// На каком языке говорит окно. Выбор хранит и применяет главный процесс (electron/language.js): языком нужны
// уведомления, меню в трее и ошибки ядра, а они бывают и без окна. Окно узнаёт язык ещё до первой строки своего
// кода и до перезагрузки его не меняет, поэтому переведённые надписи можно хранить в обычных константах.
import { type Language, type LanguageChoice } from './types'

interface LanguageBridge {
  language?: { now: Language; choice: LanguageChoice }
  chooseLanguage(choice: LanguageChoice): Promise<{ ok: true; result: unknown } | { ok: false; error: string }>
}
const native = (window as unknown as { bridge?: LanguageBridge }).bridge

// Без главного процесса (витрина UI kit, стенд сверки окна) — русский
export const LANG: Language = native?.language?.now ?? 'ru'
export const LANGUAGE_CHOICE: LanguageChoice = native?.language?.choice ?? 'system'

// Как писать числа и дни. Английский — британский: сутки по 24 часа и день перед месяцем, как в русском
export const LOCALE = LANG === 'ru' ? 'ru-RU' : 'en-GB'

// Сменить язык. Если он и правда другой, окно загрузится заново
export async function chooseLanguage(choice: LanguageChoice): Promise<void> {
  const reply = await native?.chooseLanguage(choice)
  if (reply !== undefined && !reply.ok) throw new Error(reply.error)
}

document.documentElement.lang = LANG
