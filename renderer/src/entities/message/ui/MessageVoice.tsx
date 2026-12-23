import { useEffect, useRef, useState } from 'react'
import { t } from '@/shared/lang'
import { formatDuration } from '@/shared/lib'
import { Attachment, AttachmentAction, PauseIcon, PlayIcon, Waveform } from '@/shared/ui'
import { SPEEDS, speedText } from '../config/voice'
import { playVoice, setVoiceSpeed, voiceSpeed, voiceUrl } from '../lib/voicePlayer'
import { type FeedEntry, type VoiceInfo } from '../model/types'

interface Props {
  chatId: string
  entry: FeedEntry
  voice: VoiceInfo
}

// Голосовое сообщение: кнопка, полоска громкости, по которой можно перейти к любому месту, время и скорость
export function MessageVoice({ chatId, entry, voice }: Props) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0) // сколько прослушано, в миллисекундах
  const [speed, setSpeed] = useState(voiceSpeed)
  const [note, setNote] = useState<string | null>(null)
  const ready = voice.state === 'ready'

  useEffect(
    () => () => {
      audio.current?.pause()
    },
    []
  )

  // Запись готовится при первом нажатии: голосовых в ленте много, а слушают немногие
  const prepare = async () => {
    if (audio.current !== null) return audio.current
    const url = await voiceUrl(chatId, entry.id, entry.pos)
    if (url === null) throw new Error(t('Голосовое ещё не пришло'))
    const el = new Audio(url)
    el.ontimeupdate = () => setAt(el.currentTime * 1000)
    el.onplay = () => setPlaying(true)
    el.onpause = () => setPlaying(false)
    el.onended = () => {
      setPlaying(false)
      setAt(0)
    }
    el.onratechange = () => setSpeed(el.playbackRate)
    audio.current = el
    return el
  }

  const toggle = async () => {
    setNote(null)
    try {
      const el = await prepare()
      if (el.paused) await playVoice(el)
      else el.pause()
    } catch (err) {
      setNote((err as Error).message)
    }
  }

  const seek = async (fraction: number) => {
    try {
      const el = await prepare()
      el.currentTime = (fraction * voice.duration) / 1000
      setAt(fraction * voice.duration)
      if (el.paused) await playVoice(el)
    } catch (err) {
      setNote((err as Error).message)
    }
  }

  const nextSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setVoiceSpeed(next)
    setSpeed(next)
    if (audio.current !== null) audio.current.playbackRate = next
  }

  const time = playing || at > 0 ? formatDuration(at) + ' / ' + formatDuration(voice.duration) : formatDuration(voice.duration)
  return (
    <Attachment
      data-testid="message-voice"
      data-state={voice.state}
      data-playing={playing}
      data-duration={voice.duration}
      icon={playing ? <PauseIcon /> : <PlayIcon />}
      iconLabel={playing ? t('Пауза') : t('Слушать')}
      onAct={ready ? toggle : undefined}
      title={<Waveform bars={voice.wave} value={at / Math.max(1, voice.duration)} label={t('Голосовое сообщение')} onSeek={ready ? seek : undefined} data-testid="voice-wave" />}
      meta={note ?? (ready ? time : t('Голосовое загружается, {duration}', { duration: formatDuration(voice.duration) }))}
      actions={
        ready ? (
          <AttachmentAction data-testid="voice-speed" title={t('Скорость')} onClick={nextSpeed}>
            {speedText(speed)}
          </AttachmentAction>
        ) : undefined
      }
    />
  )
}
