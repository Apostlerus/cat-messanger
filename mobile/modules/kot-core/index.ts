import { NativeModule, requireNativeModule } from 'expo'

// Часть приложения на Kotlin (android/src/main/java/kot/core): движок с ядром Kot и всё, что умеет только система
declare class KotCore extends NativeModule<{ message: (event: { json: string }) => void }> {
  // Вопрос ядру; параметры и ответ — текст JSON
  ask(channel: string, method: string, params: string): Promise<string>
  copy(text: string): Promise<void>
  paste(): Promise<string>
  // Настройки этого телефона
  pref(name: string): string | null
  setPref(name: string, value: string | null): void
  // Какой чат просит открыть уведомление, которым запустили Kot
  opened(): string | null
  // Служба в фоне. null — человек ещё не решал, нужна ли она
  online(): boolean | null
  setOnline(on: boolean): void
  // Разрешено ли Kot работать, когда телефон лежит без дела, и просьба это разрешить
  unrestricted(): boolean
  askUnrestricted(): void
}

export default requireNativeModule<KotCore>('KotCore')
