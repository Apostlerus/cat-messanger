import { t } from '@/shared/lang'
import { cleanName } from './microphone'

// Камера, которую можно выбрать
export interface CameraInfo {
  // Номер, который даёт браузер. Между запусками не меняется
  id: string
  name: string
}

const KEY = 'messenger.camera'

// Какую картинку просить. Камера даст ближайшую из тех, что умеет, а при слабой сети браузер уменьшит её сам
const PICTURE = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }

// Почему камера не включилась. Ключ — имя ошибки браузера
const REFUSALS: Record<string, string> = {
  NotFoundError: t('Камера не найдена. Подключите её и попробуйте ещё раз'),
  NotAllowedError: t('Система не даёт доступ к камере. В Windows его разрешают так: «Параметры», «Конфиденциальность и защита», «Камера»'),
  NotReadableError: t('Камера не включается: она занята другой программой или отключена'),
  OverconstrainedError: t('Эта камера отключена. Выберите другую')
}

// Какие камеры есть. Сами они при этом не включаются
export async function listCameras(): Promise<CameraInfo[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter(({ kind, deviceId }) => kind === 'videoinput' && deviceId !== '')
    .map(({ deviceId: id, label }) => ({ id, name: cleanName(label) || t('Камера без названия') }))
}

// Какую камеру человек выбрал на этом устройстве. null — ещё не выбирал
export function savedCamera(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function saveCamera(id: string) {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // Хранилище недоступно: выбор продержится до конца звонка
  }
}

// Включает камеру. null — любую: списка нет или он пуст
export async function openCamera(id: string | null): Promise<MediaStream> {
  const which = id === null ? {} : { deviceId: { exact: id } }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...which, ...PICTURE } })
  } catch (err) {
    const { name, message } = err as DOMException
    throw new Error(REFUSALS[name] ?? t('Камера не включилась: {message}', { message }))
  }
}

export function closeCamera(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop()
}
