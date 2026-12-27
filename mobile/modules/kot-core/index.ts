import { type ComponentType, type Ref } from 'react'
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
  // Выбрать к отправке: gallery — фото и видео, camera — снять, file — любые файлы. Ответы — тексты JSON (Picked.kt):
  // choose — ярлыки выбранного, prepare — что под ярлыком. forget — под этим ярлыком больше ничего не нужно
  choose(kind: string): Promise<string>
  prepare(ticket: string): Promise<string>
  forget(ticket: string): void
  // Картинка для своей гифки (picture) или стикера (sticker): текст JSON, null — передумали
  pick(kind: string): Promise<string | null>
  // Своя картинка под лентой: копия в папке Kot, ответ — её адрес, null — передумали
  pickWallpaper(): Promise<string | null>
  // Новая аватарка (Portrait.kt): выбрать картинку из галереи (picture) или снять (camera), вырезать из неё квадрат,
  // отпустить. Ответы — тексты JSON, null — передумали
  portraitOpen(kind: string): Promise<string | null>
  portraitCut(x: number, y: number, side: number): Promise<string>
  portraitDrop(): void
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
  // Эмодзи картинками (EmojiArt.kt): для каких они есть и по каким правилам их узнаёт поле ввода. codes — выражение для
  // кодов вроде «:)», его группы стоят в том же порядке, что ids; one — для одного смайлика Юникода
  emojiNames(): string[]
  emojiStart(codes: string, ids: string[], one: string): void
  // Настройки этого телефона
  pref(name: string): string | null
  setPref(name: string, value: string | null): void
  // Язык Kot: на каком он говорит (now) и что выбрал человек (choice): system, ru, en. true — язык стал другим
  language(): { now: 'ru' | 'en'; choice: 'system' | 'ru' | 'en' }
  chooseLanguage(choice: string): Promise<boolean>
  // Что просит открыть нажатое уведомление: чат и сообщение в нём
  opened(): { id: string; msg: string | null } | null
  // Что отдала другая программа через «Поделиться»: текст JSON (Given.kt), null — ничего
  given(): string | null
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
  // Звуки (Sounds.kt): что выбрано, выбрать, дать послушать (false — телефон сейчас без звука) и замолчать
  sound(kind: string): string
  chooseSound(kind: string, id: string): void
  playSound(kind: string, id: string): boolean
  hushSound(): void
  // Показывает ли Android звонок во весь экран, когда телефон заперт, и настройка, где это включают
  callScreenAllowed(): boolean
  openCallScreen(): void
  // Разрешено ли Kot работать, когда телефон лежит без дела, и просьба это разрешить
  unrestricted(): boolean
  askUnrestricted(): void
}

export default requireNativeModule<KotCore>('KotCore')

// Поле ввода с картинками: внутри лежит обычный TextInput, а здесь то, чего он не умеет (FieldView.kt)
export interface FieldHandle {
  setText(text: string): Promise<void>
  insert(piece: string, apart: boolean): Promise<void>
  replace(from: number, to: number, piece: string): Promise<void>
  erase(): Promise<void>
  hideKeyboard(): Promise<void>
  showKeyboard(): Promise<void>
}
// onPictures — в поле вставили картинки: given — ярлыки текстом JSON, как у choose. onFail — вставить не вышло. onReady —
// поле построено, text — что в нём: до этого setText пропадает
type Said = (event: { nativeEvent: { text: string } }) => void
type FieldProps = { ref?: Ref<FieldHandle>; onPictures: (event: { nativeEvent: { given: string } }) => void; onFail: Said; onReady: Said }
export const FieldView: ComponentType<ViewProps & FieldProps> = requireNativeView('KotCore', 'FieldView')

// Живой вид с камеры, который ищет QR-код. Камера работает, пока он на экране
export const ScannerView: ComponentType<ViewProps & { onRead: Said; onFail: Said }> = requireNativeView('KotCore', 'ScannerView')

// Картинка под пальцами: увеличить двумя, подвинуть одним, приблизить и вернуть двойным нажатием. Внутри — Image во весь
// вид (contain), picture — размеры картинки. frame — сторона квадрата посередине, который в картинке выбирают: какой
// её кусок в нём сейчас, говорит onCrop. onTap — нажали, а картинка не увеличена
export interface Square {
  x: number
  y: number
  side: number
}
export const ZoomView: ComponentType<ViewProps & { picture: [number, number]; frame?: number; onTap?: () => void; onCrop?: (event: { nativeEvent: Square }) => void }> = requireNativeView('KotCore', 'ZoomView')

// Рисование пальцем (DrawView.kt). base — что под рисунком: ticket выбранной картинки или path файла, {} — чистый лист.
// brush — толщина на листе в 1280 точек. finish — готовый рисунок ярлыком: текст JSON, как у choose
export interface DrawHandle {
  undo(): Promise<void>
  redo(): Promise<void>
  fill(color: string): Promise<void>
  clear(): Promise<void>
  finish(): Promise<string>
}
export interface Drawn {
  done: number
  undone: number
  drawn: boolean
}
type DrawProps = {
  ref?: Ref<DrawHandle>
  base: { ticket?: string; path?: string }
  eraser: boolean
  ink: string
  brush: number
  onChange: (event: { nativeEvent: Drawn }) => void
  onFail: Said
}
export const DrawView: ComponentType<ViewProps & DrawProps> = requireNativeView('KotCore', 'DrawView')

// Картинка звонка: which — remote (собеседник) или own (своя камера). whole — показать кадр целиком, а не заполнить рамку
export const CallView: ComponentType<ViewProps & { which: 'remote' | 'own'; mirror?: boolean; whole?: boolean }> = requireNativeView('KotCore', 'CallView')
