// То, что умеет только телефон: связь с ядром, служба в фоне, буфер обмена
import { ask } from './bridge'
import { PermissionsAndroid, Platform, ToastAndroid } from 'react-native'
import { t } from '@/shared/lang'
import KotCore, { CallView, DrawView, FieldView, ScannerView, ZoomView, type DrawHandle, type Drawn, type FieldHandle, type RecordState, type Square, type VoiceEvent } from '../../../modules/kot-core'

export { CallView as CallVideo, DrawView, FieldView, ScannerView, ZoomView, type DrawHandle, type Drawn, type FieldHandle, type RecordState, type Square, type VoiceEvent }

// Эмодзи картинками: для каких они есть, и правила, по которым их узнаёт поле ввода (~/shared/emoji)
export const emojiNames = () => KotCore.emojiNames()
export const startEmoji = (codes: string, ids: string[], one: string) => KotCore.emojiStart(codes, ids, one)

export const pasteText = () => KotCore.paste()

// Короткое слово внизу экрана: что получилось
export const toast = (text: string) => ToastAndroid.show(text, ToastAndroid.SHORT)

// Выбранное к отправке. Картинка уже уменьшена и без сведений о месте съёмки. Сами байты остаются у системы под ярлыком
// ticket: ядро возьмёт их, когда сообщение уходит. thumb — маленькая картинка, JPEG строкой base64
export type PickKind = 'gallery' | 'camera' | 'file'
export type Picked =
  | { kind: 'picture'; picture: { ticket: string; mime: string; width: number; height: number; size: number; reduced: boolean; thumb: string } }
  | { kind: 'file'; file: { name: string; size: number; mime: string; ticket: string; data: null; thumb: string | null } }

// Сколько отправляется за один раз (Picked.kt)
export const MOST_PICKED = 30

// Ярлыки выбранного, вставленного или отданного другой программой; left — сколько оказалось сверх MOST_PICKED. Готовят
// его по одному: prepareAttachment
export interface Offered {
  tickets: string[]
  left: number
}

// Выбрать, хоть сразу несколько. Пусто — человек передумал
export async function chooseAttachments(kind: PickKind): Promise<Offered> {
  if (kind === 'camera' && !(await allowCamera())) throw new Error(NO_CAMERA)
  return JSON.parse(await KotCore.choose(kind))
}
export const prepareAttachment = async (ticket: string): Promise<Picked> => JSON.parse(await KotCore.prepare(ticket))
export const forgetAttachment = (ticket: string) => KotCore.forget(ticket)

// Рисунок готов: дальше он идёт тем же путём, что выбранная картинка, под своим ярлыком
export const finishDrawing = async (sheet: DrawHandle): Promise<string> => (JSON.parse(await sheet.finish()) as { tickets: string[] }).tickets[0]

// Картинка для своих гифок и стикеров: сразу с байтами. Гифка приходит как есть, у стикера цел прозрачный фон. file —
// для своей коллекции она не годится; null — человек передумал
export type OwnPicked = { kind: 'picture'; picture: { data: string; mime: string; width: number; height: number } } | { kind: 'file'; mime: string }
export async function pickOwnPicture(kind: 'picture' | 'sticker'): Promise<OwnPicked | null> {
  const picked = await KotCore.pick(kind)
  return picked === null ? null : JSON.parse(picked)
}

// Своя картинка под лентой: выбрать и оставить в папке Kot уменьшенную копию. Ответ — её адрес, null — передумали
export const pickWallpaper = () => KotCore.pickWallpaper()

// Новая аватарка: выбрать картинку, вырезать из неё квадрат (он в точках самого файла), отпустить её. Размеры — у файла,
// data — чем его показать. flattened — анимация больше 2 МБ, останется первый кадр. null — человек передумал
export interface Portrait {
  data: string
  mime: string
  width: number
  height: number
  animated: boolean
  flattened: boolean
}
export const portrait = {
  async open(from: 'gallery' | 'camera'): Promise<Portrait | null> {
    if (from === 'camera' && !(await allowCamera())) throw new Error(NO_CAMERA)
    const opened = await KotCore.portraitOpen(from === 'camera' ? from : 'picture')
    return opened === null ? null : JSON.parse(opened)
  },
  cut: async ({ x, y, side }: Square): Promise<{ data: string; mime: string; width: number; height: number; crop: Square | null }> => JSON.parse(await KotCore.portraitCut(Math.round(x), Math.round(y), Math.round(side))),
  drop: () => KotCore.portraitDrop()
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

// Что отдала другая программа через «Поделиться»: текст и ярлыки файлов. cut — текст длиннее сообщения, взято его начало.
// null — ничего не отдавали
export interface Given extends Offered {
  text: string
  cut: boolean
}
export function takeGiven(): Given | null {
  const given = KotCore.given()
  return given === null ? null : JSON.parse(given)
}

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

// Звук у сообщения, звонка и гудков. Играет его Android, поэтому выбор хранится у системы. usual — тот, что выбран в
// самом телефоне. play — дать послушать: false — телефон сейчас без звука
export const USUAL_SOUND = 'usual'
export const sounds = {
  of: (kind: string) => KotCore.sound(kind),
  choose: (kind: string, id: string) => KotCore.chooseSound(kind, id),
  play: (kind: string, id: string) => KotCore.playSound(kind, id),
  hush: () => KotCore.hushSound()
}

// Есть ли разрешение; нет — система спросит человека
async function allowed(name: 'android.permission.POST_NOTIFICATIONS' | 'android.permission.RECORD_AUDIO' | 'android.permission.CAMERA'): Promise<boolean> {
  if (await PermissionsAndroid.check(name)) return true
  return (await PermissionsAndroid.request(name)) === PermissionsAndroid.RESULTS.GRANTED
}
