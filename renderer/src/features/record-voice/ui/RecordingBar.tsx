import { t } from '@/shared/lang'
import { formatDuration } from '@/shared/lib'
import { Button, IconButton, Meter, SendIcon, Text } from '@/shared/ui'
import { MAX_VOICE_MS, type RecorderPhase } from '../model/useVoiceRecorder'
import s from './RecordingBar.module.css'

interface Props {
  phase: RecorderPhase
  elapsed: number
  level: number
  onCancel: () => void
  onSend: () => void
}

// Строка ввода, пока идёт запись голосового: красная точка, время, громкость, «Отмена» и «Отправить»
export function RecordingBar({ phase, elapsed, level, onCancel, onSend }: Props) {
  const sending = phase === 'sending'
  const left = MAX_VOICE_MS - elapsed
  return (
    <div className={s.root} data-testid="voice-recording" data-phase={phase}>
      <span className={s.dot} aria-hidden="true" />
      <Text as="span" weight="medium" className={s.time} data-testid="voice-time">
        {formatDuration(elapsed)}
      </Text>
      <Meter label={t('Громкость микрофона')} value={sending ? 0 : level} className={s.meter} />
      <Text as="span" tone="muted" size="s" className={s.hint}>
        {sending ? t('Отправляется…') : left < 60000 ? t('Осталось {duration}', { duration: formatDuration(left) }) : t('Esc — отменить')}
      </Text>
      <Button variant="soft" size="s" data-testid="voice-cancel" disabled={sending} onClick={onCancel}>
        {t('Отмена')}
      </Button>
      <IconButton label={t('Отправить голосовое')} tone="accent" data-testid="voice-send" disabled={sending} onClick={onSend}>
        <SendIcon />
      </IconButton>
    </div>
  )
}
