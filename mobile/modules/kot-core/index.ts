import { type ComponentType } from 'react'
import { type ViewProps } from 'react-native'
import { NativeModule, requireNativeModule, requireNativeView } from 'expo'

// Что делает проигрыватель голосовых: какая запись взята, звучит ли она и на какой миллисекунде
export interface VoiceEvent {
  key: string
  playing: boolean
  at: number
}

// Как идёт запись голосового: сколько миллисекунд, громкость от 0 до 1; held — остановилась, но цела
export interface RecordState {
  elapsed: number
  level: number
  held: boolean
}

// Часть приложения на Kotlin (android/src/main/java/kot/core): движок с ядром Kot и всё, что умеет только система
declare class KotCore extends NativeModule<{ message: (event: { json: string }) => void; voice: (event: VoiceEvent) => void }> {
  // Вопрос ядру; параметры и ответ — текст JSON
  ask(channel: string, method: string, params: string): Promise<string>
  copy(text: string): Promise<void>
  paste(): Promise<string>
  // Выбрать к отправке: gallery — фото и видео, camera — снять, file — любой файл. Ответ — текст JSON, null — передумали
  pick(kind: string): Promise<string | null>
  // QR-код с картинки из галереи: null — передумали, пустая строка — кода на ней нет
  readQr(): Promise<string | null>
  // «Поделиться» текстом; rows — клетки QR-кода строками из 0 и 1: тогда уходит картинка с кодом, а текст — под ней
  share(text: string, rows: string[] | null): Promise<void>
  // Записать голосовое. Готовое — текст JSON { data, mime, duration, wave }
  recordStart(): Promise<void>
  recordState(): RecordState
  recordHold(): void
  recordFinish(): Promise<string>
  recordCancel(): Promise<void>
  // Не гасить экран
  keepScreen(on: boolean): Promise<void>
  // Послушать голосовое: key — как его называть, data — запись строкой base64
  voiceOpen(key: string, data: string): Promise<void>
  voicePlay(): Promise<void>
  voicePause(): Promise<void>
  voiceSeek(at: number): Promise<void>
  voiceSpeed(value: number): Promise<void>
  voiceStop(): Promise<void>
  // Настройки этого телефона
  pref(name: string): string | null
  setPref(name: string, value: string | null): void
  // Язык Kot: на каком он говорит (now) и что выбрал человек (choice): system, ru, en. true — язык стал другим
  language(): { now: 'ru' | 'en'; choice: 'system' | 'ru' | 'en' }
  chooseLanguage(choice: string): Promise<boolean>
  // Что просит открыть нажатое уведомление: чат и сообщение в нём
  opened(): { id: string; msg: string | null } | null
  // Поменять день (date) или час (time) у времени at в миллисекундах; null — передумали
  pickMoment(kind: string, at: number, dark: boolean): Promise<number | null>
  // Запретить снимки экрана
  secure(on: boolean): Promise<void>
  // Не показывать последний экран в списке недавних программ (Android 13 и новее)
  hideRecents(on: boolean): Promise<void>
  // Служба в фоне. null — человек ещё не решал, нужна ли она
  online(): boolean | null
  setOnline(on: boolean): void
  // Видны ли человеку уведомления о сообщениях, и настройки Android, где их включают
  noticesAllowed(): boolean
  openNotices(): void
  // Показывает ли Android звонок во весь экран, когда телефон заперт, и настройка, где это включают
  callScreenAllowed(): boolean
  openCallScreen(): void
  // Разрешено ли Kot работать, когда телефон лежит без дела, и просьба это разрешить
  unrestricted(): boolean
  askUnrestricted(): void
}

export default requireNativeModule<KotCore>('KotCore')

// Живой вид с камеры, который ищет QR-код. Камера работает, пока он на экране
type Said = (event: { nativeEvent: { text: string } }) => void
export const ScannerView: ComponentType<ViewProps & { onRead: Said; onFail: Said }> = requireNativeView('KotCore', 'ScannerView')

// Картинка звонка: which — remote (собеседник) или own (своя камера). whole — показать кадр целиком, а не заполнить рамку
export const CallView: ComponentType<ViewProps & { which: 'remote' | 'own'; mirror?: boolean; whole?: boolean }> = requireNativeView('KotCore', 'CallView')
