// Голосовые: запись берётся у ядра, когда её первый раз слушают, и играет в проигрывателе телефона. Он один на всё
// приложение, поэтому ленту можно листать: звук не прервётся, когда сообщение уйдёт с экрана
import { useSyncExternalStore } from 'react'
import { readVoice, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { player, type VoiceEvent } from '~/shared/native'

const NOTHING: VoiceEvent = { key: '', playing: false, at: 0 }
let now = NOTHING
// Скорость общая для всех голосовых
let speed = 1
// Какая запись взята проигрывателем; пусто — никакая
let opened = ''
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())

player.listen((event) => {
  // Прежнее голосовое замолкает, когда уже выбрано следующее
  if (event.key !== opened && event.playing) return
  now = event
  tell()
})

const keyOf = (chatId: string, entry: FeedEntry) => chatId + ':' + entry.id

async function take(chatId: string, entry: FeedEntry) {
  const key = keyOf(chatId, entry)
  if (opened === key) return
  opened = key
  try {
    const voice = await readVoice(chatId, entry.pos)
    if (voice === null) throw new Error(t('Голосовое ещё не пришло'))
    // Пока запись читали, нажали на другую
    if (opened !== key) return
    await player.open(key, voice.data)
    await player.speed(speed)
  } catch (err) {
    if (opened === key) opened = ''
    throw err
  }
}

// Слушать или остановить
export async function toggleVoice(chatId: string, entry: FeedEntry) {
  if (now.key === keyOf(chatId, entry) && now.playing) return player.pause()
  await take(chatId, entry)
  if (opened === keyOf(chatId, entry)) await player.play()
}

// Слушать с этого места; at — миллисекунды от начала
export async function seekVoice(chatId: string, entry: FeedEntry, at: number) {
  await take(chatId, entry)
  if (opened !== keyOf(chatId, entry)) return
  await player.seek(at)
  await player.play()
}

export function setVoiceSpeed(value: number) {
  speed = value
  void player.speed(value)
  tell()
}

// Замолчать и забыть запись: вышли из чата (и когда Kot закрылся код-паролем), начали записывать своё
export function stopVoice() {
  opened = ''
  void player.stop()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

// Что сейчас с этим голосовым: звучит ли и сколько прослушано
export const useVoice = (chatId: string, entry: FeedEntry) => useSyncExternalStore(subscribe, () => (now.key === keyOf(chatId, entry) ? now : NOTHING))
export const useVoiceSpeed = () => useSyncExternalStore(subscribe, () => speed)
