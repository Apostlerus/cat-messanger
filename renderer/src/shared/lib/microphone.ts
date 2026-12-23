import { t } from '@/shared/lang'

// Микрофон: какие есть, какой выбран на этом устройстве, как его включить. Им пользуются звонки и запись голосовых
// В конце имени браузер дописывает номер устройства USB, человеку он ни к чему: «(17a0:0303)»
export const cleanName = (label: string) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')

// Микрофон, который можно выбрать
export interface MicrophoneInfo {
  // Номер, который даёт браузер. Между запусками не меняется
  id: string
  name: string
  // Что за ним стоит сейчас. У «как в системе» меняется, когда в системе выбирают другой микрофон
  source: string
}

// Под этим номером браузер отдаёт микрофон, который стоит в системе по умолчанию
export const SYSTEM = 'default'

const KEY = 'messenger.microphone'

// Почему микрофон не включился. Ключ — имя ошибки браузера
const REFUSALS: Record<string, string> = {
  NotFoundError: t('Микрофон не найден. Подключите его и попробуйте ещё раз'),
  NotAllowedError: t('Система не даёт доступ к микрофону. В Windows его разрешают так: «Параметры», «Конфиденциальность и защита», «Микрофон»'),
  NotReadableError: t('Микрофон не включается: он занят другой программой или отключён'),
  OverconstrainedError: t('Этот микрофон отключён. Выберите другой')
}

// Какие микрофоны есть. Сами они при этом не включаются
export async function listMicrophones(): Promise<MicrophoneInfo[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  // communications — тот же микрофон ещё раз: его Windows предлагает программам для звонков
  const inputs = all.filter(({ kind, deviceId }) => kind === 'audioinput' && deviceId !== '' && deviceId !== 'communications')
  return inputs.map(({ deviceId: id, groupId, label }) => {
    const source = groupId + ' ' + label
    if (id !== SYSTEM) return { id, name: cleanName(label) || t('Микрофон без названия'), source }
    // Подпись у него «Default - <имя>»: по ней видно, какой это из остальных
    const same = inputs.find((other) => other.deviceId !== SYSTEM && other.label !== '' && label.endsWith(other.label))
    return { id, name: same === undefined ? t('Как в системе') : t('{cleanName} · как в системе', { cleanName: cleanName(same.label) }), source }
  })
}

// Какой микрофон человек выбрал на этом устройстве. Пока не выбирал — тот, что в системе
export function savedMicrophone(): string {
  try {
    return localStorage.getItem(KEY) ?? SYSTEM
  } catch {
    return SYSTEM
  }
}

export function saveMicrophone(id: string) {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // Хранилище недоступно: выбор продержится до конца звонка
  }
}

// Включает микрофон. Эхо, шум и громкость приводит в порядок сам браузер.
// Микрофон просим именно этот (exact): на просьбу помягче Chromium включает тот, что в системе
export async function openMicrophone(id: string): Promise<MediaStream> {
  const which = id === SYSTEM ? {} : { deviceId: { exact: id } }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { ...which, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    })
  } catch (err) {
    const { name, message } = err as DOMException
    throw new Error(REFUSALS[name] ?? t('Микрофон не включился: {message}', { message }))
  }
}

export function closeMicrophone(mic: MediaStream) {
  for (const track of mic.getTracks()) track.stop()
}
