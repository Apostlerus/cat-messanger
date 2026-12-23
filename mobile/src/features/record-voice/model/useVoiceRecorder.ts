import { useEffect, useRef, useState } from 'react'
import { sendVoice } from '@/entities/message'
import { t } from '@/shared/lang'
import { recorder, type RecordState } from '~/shared/native'

// Дольше голосовое не бывает: на пятнадцатой минуте оно уходит само
export const MAX_VOICE_MS = 15 * 60 * 1000
// Короче этого — скорее случайное нажатие: такое не отправляется
const MIN_VOICE_MS = 700

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'sending'

interface Options {
  chatId: string
  // На какое сообщение это ответ: место в ленте или null. Спрашивается в момент отправки
  replyTo: () => number | null
  // Запись началась и голосовое ушло
  onStart: () => void
  onSent: () => Promise<void>
  // Отказ текстом для человека; null снимает прежний
  onError: (message: string | null) => void
}

const SILENT: RecordState = { elapsed: 0, level: 0, held: false }

// Запись голосового: нажали на микрофон — пошла, видно время и громкость. Пишет её система, в память
// (modules/kot-core, Recorder.kt). Свернули Kot или позвонили — запись останавливается, но не пропадает
export function useVoiceRecorder(options: Options) {
  const [phase, setPhase] = useState<RecorderPhase>('idle')
  const [state, setState] = useState(SILENT)
  const latest = useRef(options)
  latest.current = options
  const here = useRef(true)

  // Ушли из чата посреди записи: она выбрасывается
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      void recorder.cancel()
    }
  }, [])

  const start = async () => {
    if (phase !== 'idle') return
    latest.current.onError(null)
    setPhase('starting')
    setState(SILENT)
    latest.current.onStart()
    try {
      await recorder.start()
      if (here.current) setPhase('recording')
      else await recorder.cancel()
    } catch (err) {
      setPhase('idle')
      latest.current.onError((err as Error).message)
    }
  }

  const send = async () => {
    if (phase !== 'recording') return
    setPhase('sending')
    try {
      const voice = await recorder.finish()
      if (voice.duration < MIN_VOICE_MS) throw new Error(t('Запись слишком короткая: нажмите на микрофон и говорите'))
      const { chatId, replyTo, onSent } = latest.current
      await sendVoice(chatId, voice, replyTo())
      await onSent()
    } catch (err) {
      latest.current.onError((err as Error).message)
    } finally {
      setPhase('idle')
    }
  }

  const cancel = () => {
    if (phase !== 'recording') return
    void recorder.cancel()
    setPhase('idle')
  }

  const finish = useRef(send)
  finish.current = send
  useEffect(() => {
    if (phase !== 'recording') return
    const timer = setInterval(() => {
      const now = recorder.state()
      setState(now)
      if (now.elapsed >= MAX_VOICE_MS) void finish.current()
    }, 100)
    return () => clearInterval(timer)
  }, [phase])

  return {
    phase,
    // Сколько уже записано, в миллисекундах; громкость сейчас, от 0 до 1; held — запись остановилась, но цела
    ...state,
    start,
    // Остановить запись, но оставить
    hold: () => recorder.hold(),
    send: () => void send(),
    cancel
  }
}
