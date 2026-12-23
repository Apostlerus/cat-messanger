// Язык Kot на телефоне: хранит его Kotlin (Words.kt), он же нужен уведомлениям, когда окна нет.
// Отдельно от index.ts: переводом пользуется и тот
import { reloadAppAsync } from 'expo'
import KotCore from '../../../modules/kot-core'

export const language = () => KotCore.language()

// Если язык стал другим, окно загружается заново
export async function saveLanguage(choice: string): Promise<void> {
  if (await KotCore.chooseLanguage(choice)) await reloadAppAsync()
}
