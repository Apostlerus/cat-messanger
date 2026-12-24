// То, что умеет только телефон: связь с ядром, служба в фоне, буфер обмена
import { ask } from './bridge'
import { PermissionsAndroid, Platform, ToastAndroid } from 'react-native'
import { t } from '@/shared/lang'
import KotCore, { CallView, ScannerView, type RecordState, type VoiceEvent } from '../../../modules/kot-core'

export { CallView as CallVideo, ScannerView, type RecordState, type VoiceEvent }

export const pasteText = () => KotCore.paste()

// Короткое слово внизу экрана: что получилось
export const toast = (text: string) => ToastAndroid.show(text, ToastAndroid.SHORT)

// Выбранное к отправке. Картинка уже уменьшена и без сведений о месте съёмки; у файла — ярлык, под которым его
// отправит ядро. null — человек передумал
// picture — только картинка из галереи: гифка приходит как есть. sticker — она же для своих стикеров: уменьшена, а
// прозрачный фон цел; не подходит — отказ (pages/chat/ui/CollectionGrid.tsx)
export type PickKind = 'gallery' | 'camera' | 'file' | 'picture' | 'sticker'
export type Picked =
  | { kind: 'picture'; picture: { data: string; mime: string; width: number; height: number; size: number; reduced: boolean } }
  | { kind: 'file'; file: { name: string; size: number; mime: string; ticket: string; data: null } }
export async function pickAttachment(kind: PickKind): Promise<Picked | null> {
  if (kind === 'camera' && !(await allowCamera())) throw new Error(NO_CAMERA)
  const picked = await KotCore.pick(kind)
  return picked === null ? null : JSON.parse(picked)
}

// Камера: для снимка и для QR-кода
export const NO_CAMERA = t('Kot не может снимать: разрешите ему камеру в настройках телефона, в разделе приложений')
export const allowCamera = () => allowed('android.permission.CAMERA')
export const allowMicrophone = () => allowed('android.permission.RECORD_AUDIO')

// QR-код с картинки из галереи: null — человек передумал, пустая строка — кода на ней не нашлось
export const readQrPicture = () => KotCore.readQr()

// «Поделиться»: кому и какой программой, человек выбирает в окне системы. rows — клетки QR-кода строками из 0 и 1:
// тогда уходит картинка с кодом, а текст идёт под ней
export const share = (text: string, rows: string[] | null = null) => KotCore.share(text, rows)

// Запись голосового. Экран, пока она идёт, не гаснет
export interface Recorded {
  data: string
  mime: string
  duration: number
  wave: number[]
}
export const recorder = {
  async start() {
    if (!(await allowed('android.permission.RECORD_AUDIO'))) throw new Error(t('Kot не может записывать: разрешите ему микрофон в настройках телефона, в разделе приложений'))
    await KotCore.recordStart()
    await KotCore.keepScreen(true)
  },
  state: () => KotCore.recordState(),
  hold: () => KotCore.recordHold(),
  async finish(): Promise<Recorded> {
    void KotCore.keepScreen(false)
    return JSON.parse(await KotCore.recordFinish())
  },
  async cancel() {
    void KotCore.keepScreen(false)
    await KotCore.recordCancel()
  }
}

// Проигрыватель голосовых: одно за раз
export const player = {
  open: (key: string, data: string) => KotCore.voiceOpen(key, data),
  play: () => KotCore.voicePlay(),
  pause: () => KotCore.voicePause(),
  seek: (at: number) => KotCore.voiceSeek(Math.round(at)),
  speed: (value: number) => KotCore.voiceSpeed(value),
  stop: () => KotCore.voiceStop(),
  listen: (listener: (event: VoiceEvent) => void) => KotCore.addListener('voice', listener)
}

// Звонок: его ведёт ядро телефона (phone/calls.js), а окно только просит
export async function callRequest<T = null>(action: string, params: unknown = {}): Promise<T> {
  const reply = await ask('call', action, params)
  if (!reply.ok) throw new Error(reply.error)
  return reply.result as T
}

// Не гасить экран: на нём видео
export const keepScreen = (on: boolean) => KotCore.keepScreen(on)

// Показывает ли Android звонок во весь экран, когда телефон заперт: с Android 14 это отдельная настройка
export const callScreenAllowed = () => KotCore.callScreenAllowed()
export const openCallScreen = () => KotCore.openCallScreen()

// Что просит открыть нажатое уведомление: чат и, если это напоминание, сообщение в нём. Отвечает один раз
export const askedToOpen = () => KotCore.opened()

// Поменять у времени at день или час в окошке самого Android. null — человек передумал
export const pickMoment = (kind: 'date' | 'time', at: number, dark: boolean) => KotCore.pickMoment(kind, at, dark)

// На экране пароль: снимок экрана сделать нельзя
export const secureScreen = (on: boolean) => KotCore.secure(on)

// Включён код-пароль: последний экран в списке недавних программ не виден
export const hideRecents = (on: boolean) => KotCore.hideRecents(on)

// Держать ли Kot на связи с закрытым окном. null — человек ещё не решал
export const isOnline = () => KotCore.online()
export const setOnline = (on: boolean) => KotCore.setOnline(on)

// Разрешено ли Kot работать, когда телефон лежит без дела
export const isUnrestricted = () => KotCore.unrestricted()
export const askUnrestricted = () => KotCore.askUnrestricted()

// Уведомления: с Android 13 система спрашивает человека
export async function askNotices(): Promise<boolean> {
  if (Number(Platform.Version) < 33) return true
  return allowed('android.permission.POST_NOTIFICATIONS')
}

// Видны ли уведомления о сообщениях: человек мог отказать или выключить их потом. Второй раз Android не спросит,
// остаются только его настройки
export const noticesAllowed = () => KotCore.noticesAllowed()
export const openNotices = () => KotCore.openNotices()

// Есть ли разрешение; нет — система спросит человека
async function allowed(name: 'android.permission.POST_NOTIFICATIONS' | 'android.permission.RECORD_AUDIO' | 'android.permission.CAMERA'): Promise<boolean> {
  if (await PermissionsAndroid.check(name)) return true
  return (await PermissionsAndroid.request(name)) === PermissionsAndroid.RESULTS.GRANTED
}
