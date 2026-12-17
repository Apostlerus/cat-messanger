// Голосовые сообщения: запись берётся у ядра один раз и играет в окне. Звучит одно голосовое за раз:
// новое останавливает прежнее
import { readVoice } from '../api/messageApi'

const urls = new Map<string, string>()
let current: HTMLAudioElement | null = null
// Скорость общая для всех голосовых: включили 1,5× — так и слушаются следующие
let speed = 1

export const voiceSpeed = () => speed
export const SPEEDS = [1, 1.5, 2]

export function setVoiceSpeed(value: number) {
  speed = value
  if (current !== null) current.playbackRate = value
}

// Адрес blob: для записи голосового. null — на этом устройстве её пока нет
export async function voiceUrl(chatId: string, id: string, pos: number): Promise<string | null> {
  const key = chatId + ':' + id
  const hit = urls.get(key)
  if (hit !== undefined) return hit
  const voice = await readVoice(chatId, pos)
  if (voice === null) return null
  const bytes = Uint8Array.from(atob(voice.data), (c) => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: voice.mime }))
  urls.set(key, url)
  return url
}

// Играть эту запись. Прежняя, если играла, останавливается
export function playVoice(audio: HTMLAudioElement) {
  if (current !== null && current !== audio) current.pause()
  current = audio
  audio.playbackRate = speed
  return audio.play()
}
