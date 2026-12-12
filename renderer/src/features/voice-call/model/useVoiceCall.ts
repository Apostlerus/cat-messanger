import { useEffect, useState, useSyncExternalStore } from 'react'
import { VoiceCall } from './voiceCall'

// Звонок для страницы: состояние и действия. Вызывается один раз, там, где окно собрано целиком:
// входящий звонок приходит, что бы ни было открыто
export function useVoiceCall() {
  const [voice] = useState(() => new VoiceCall())
  const state = useSyncExternalStore(voice.subscribe, voice.snapshot)
  useEffect(voice.attach, [voice])
  return { state, voice }
}
