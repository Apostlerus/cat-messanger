import { SPEEDS, speedText, type FeedEntry, type VoiceInfo } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatDuration, useAction } from '@/shared/lib'
import { Attachment, AttachmentAction, Waveform } from '~/shared/ui'
import { seekVoice, setVoiceSpeed, toggleVoice, useVoice, useVoiceSpeed } from '../lib/voicePlayer'

interface Props {
  chatId: string
  entry: FeedEntry
  voice: VoiceInfo
  onLongPress: () => void
}

// Голосовое сообщение: кнопка, полоска громкости, по которой можно перейти к любому месту, время и скорость
export function MessageVoice({ chatId, entry, voice, onLongPress }: Props) {
  const { playing, at } = useVoice(chatId, entry)
  const speed = useVoiceSpeed()
  const { error, run } = useAction()
  const ready = voice.state === 'ready'
  const whole = formatDuration(voice.duration)
  const time = playing || at > 0 ? formatDuration(Math.min(at, voice.duration)) + ' / ' + whole : whole

  return (
    <Attachment
      testID="message-voice"
      icon={playing ? 'Pause' : 'Play'}
      label={playing ? t('Пауза') : t('Слушать голосовое, {whole}', { whole })}
      onPress={ready ? () => void run(() => toggleVoice(chatId, entry)) : undefined}
      onLongPress={onLongPress}
      title={<Waveform testID="voice-wave" bars={voice.wave} value={at / Math.max(1, voice.duration)} onSeek={ready ? (part) => void run(() => seekVoice(chatId, entry, part * voice.duration)) : undefined} onLongPress={onLongPress} />}
      meta={error ?? (ready ? time : t('Голосовое загружается, {whole}', { whole }))}
      failed={error !== null}
      aside={
        ready && (
          <AttachmentAction testID="voice-speed" label={t('Скорость {speedText}', { speedText: speedText(speed) })} onPress={() => setVoiceSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}>
            {speedText(speed)}
          </AttachmentAction>
        )
      }
    />
  )
}
