import { useEffect, useRef, useState } from 'react'
import { closeMicrophone, openMicrophone, savedMicrophone } from '@/shared/lib'
import { sendVoice } from '@/entities/message'
import { t } from '@/shared/lang'
import { waveOf } from '../lib/wave'

// Дольше голосовое не бывает: на пятнадцатой минуте оно уходит само
export const MAX_VOICE_MS = 15 * 60 * 1000
// Короче этого — скорее случайное нажатие: такое не отправляется
const MIN_VOICE_MS = 700
// Opus в WebM: так пишет Chromium, и так голосовое примет ядро (core/attach.js)
const MIME = 'audio/webm;codecs=opus'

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

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      resolve(url.slice(url.indexOf(',') + 1))
    }
    reader.onerror = () => reject(new Error(t('Запись не удалось прочитать')))
    reader.readAsDataURL(blob)
  })

// Запись голосового с микрофона, выбранного в настройках. Щелчок по микрофону — запись пошла, видно время
// и громкость; «Отправить» — ушло, «Отмена» или Esc — запись выброшена
export function useVoiceRecorder(options: Options) {
  const [phase, setPhase] = useState<RecorderPhase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const latest = useRef(options)
  latest.current = options
  const run = useRef<{
    stream: MediaStream
    recorder: MediaRecorder
    chunks: Blob[]
    startedAt: number
    timer: number
    context: AudioContext
    finish: ((send: boolean) => void) | null
  } | null>(null)

  const release = () => {
    const now = run.current
    if (now === null) return
    window.clearInterval(now.timer)
    closeMicrophone(now.stream)
    void now.context.close()
    run.current = null
    setLevel(0)
  }

  // Чат закрыли или сменили посреди записи: микрофон выключается, запись выбрасывается
  useEffect(
    () => () => {
      const now = run.current
      if (now !== null && now.recorder.state !== 'inactive') {
        now.recorder.onstop = null
        now.recorder.stop()
      }
      release()
      setPhase('idle')
      setElapsed(0)
    },
    [options.chatId]
  )

  const stop = (send: boolean) => {
    const now = run.current
    if (now === null || now.recorder.state === 'inactive') return
    const duration = Math.min(MAX_VOICE_MS, Math.round(performance.now() - now.startedAt))
    now.recorder.onstop = async () => {
      const blob = new Blob(now.chunks, { type: 'audio/webm' })
      release()
      if (!send) {
        setPhase('idle')
        return
      }
      if (duration < MIN_VOICE_MS) {
        setPhase('idle')
        latest.current.onError(t('Запись слишком короткая: нажмите на микрофон и говорите'))
        return
      }
      setPhase('sending')
      try {
        const bytes = await blob.arrayBuffer()
        const wave = await waveOf(bytes, duration)
        await sendVoice(latest.current.chatId, { data: await toBase64(blob), mime: 'audio/webm', duration, wave }, latest.current.replyTo())
        await latest.current.onSent()
      } catch (err) {
        latest.current.onError((err as Error).message)
      } finally {
        setPhase('idle')
      }
    }
    now.recorder.stop()
  }

  const start = async () => {
    if (phase !== 'idle') return
    latest.current.onError(null)
    setPhase('starting')
    setElapsed(0)
    let stream: MediaStream | null = null
    try {
      stream = await openMicrophone(savedMicrophone())
      const recorder = new MediaRecorder(stream, { mimeType: MIME, audioBitsPerSecond: 32000 })
      const chunks: Blob[] = []
      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) chunks.push(evt.data)
      }
      const context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      context.createMediaStreamSource(stream).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const startedAt = performance.now()
      const timer = window.setInterval(() => {
        const passed = performance.now() - startedAt
        setElapsed(passed)
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        for (const one of samples) sum += one * one
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4))
        if (passed >= MAX_VOICE_MS) stop(true)
      }, 100)
      run.current = { stream, recorder, chunks, startedAt, timer, context, finish: null }
      recorder.start(1000)
      setPhase('recording')
      latest.current.onStart()
    } catch (err) {
      if (stream !== null && run.current === null) closeMicrophone(stream)
      release()
      setPhase('idle')
      latest.current.onError((err as Error).message)
    }
  }

  // Esc во время записи — отмена. Открыто окно или меню — Esc закрывает его, а запись идёт дальше
  useEffect(() => {
    if (phase !== 'recording') return
    const key = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape' && !evt.defaultPrevented) {
        evt.preventDefault()
        stop(false)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [phase])

  return {
    phase,
    // Сколько уже записано, в миллисекундах
    elapsed,
    // Громкость с микрофона сейчас, от 0 до 1
    level,
    start,
    send: () => stop(true),
    cancel: () => stop(false)
  }
}
