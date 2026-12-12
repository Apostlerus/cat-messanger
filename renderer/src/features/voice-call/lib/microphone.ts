// Почему микрофон не включился. Ключ — имя ошибки браузера
const REFUSALS: Record<string, string> = {
  NotFoundError: 'Микрофон не найден. Подключите его и попробуйте ещё раз',
  NotAllowedError: 'Система не даёт доступ к микрофону. В Windows его разрешают так: «Параметры», «Конфиденциальность и защита», «Микрофон»',
  NotReadableError: 'Микрофон не включается: он занят другой программой или отключён'
}

// Включает микрофон. Эхо, шум и громкость приводит в порядок сам браузер
export async function openMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    })
  } catch (err) {
    const { name, message } = err as DOMException
    throw new Error(REFUSALS[name] ?? 'Микрофон не включился: ' + message)
  }
}

export function closeMicrophone(mic: MediaStream) {
  for (const track of mic.getTracks()) track.stop()
}
