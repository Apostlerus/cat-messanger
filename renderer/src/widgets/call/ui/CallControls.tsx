import { type ReactNode } from 'react'
import { type CallSession, type CallSessionState } from '@/features/call'
import { CameraIcon, CameraOffIcon, cx, HangUpIcon, IconButton, MicIcon, MicOffIcon, PhoneIcon } from '@/shared/ui'
import s from './CallControls.module.css'

interface Props {
  state: CallSessionState
  session: CallSession
  // Кнопки стоят поверх видео
  onVideo?: boolean
  // Ещё кнопки, перед «Завершить»
  children?: ReactNode
  className?: string
}

// Кнопки идущего звонка: микрофон, камера, завершить; у входящего — отклонить и ответить.
// Отвечают голосом или, если звонят с видео, с видео: сама камера не включается никогда
export function CallControls({ state, session, onVideo = false, children, className }: Props) {
  const { call, opening, muted, camera, canVideo } = state
  const stage = call === null ? null : call.stage
  const incoming = stage === 'incoming'
  const withVideo = call !== null && call.video
  const idle = onVideo ? 'scrim' : 'neutral'
  return (
    <div className={cx(s.root, className)}>
      {stage === 'active' && (
        <IconButton
          label={muted ? 'Включить микрофон' : 'Выключить микрофон'}
          tone={muted ? 'accent' : idle}
          filled
          size="l"
          aria-pressed={muted}
          data-testid="call-mute"
          onClick={session.toggleMute}
        >
          {muted ? <MicOffIcon /> : <MicIcon />}
        </IconButton>
      )}
      {stage !== null && !incoming && (
        <IconButton
          label={canVideo === false ? 'У собеседника старая версия Kot, видео она не умеет' : camera.on ? 'Выключить камеру' : 'Включить камеру'}
          tone={camera.on ? 'accent' : idle}
          filled
          size="l"
          aria-pressed={camera.on}
          data-testid="call-camera"
          disabled={camera.opening || canVideo === false}
          onClick={session.toggleCamera}
        >
          {camera.on ? <CameraIcon /> : <CameraOffIcon />}
        </IconButton>
      )}
      {children}
      <IconButton label={incoming ? 'Отклонить' : 'Завершить'} tone="danger" size="l" data-testid="call-end" onClick={session.end}>
        <HangUpIcon />
      </IconButton>
      {incoming && (
        <IconButton
          label={withVideo ? 'Ответить голосом' : 'Ответить'}
          tone="success"
          size="l"
          data-testid="call-accept"
          disabled={opening}
          onClick={() => session.accept(false)}
        >
          <PhoneIcon />
        </IconButton>
      )}
      {incoming && withVideo && (
        <IconButton
          label="Ответить с видео"
          tone="success"
          size="l"
          data-testid="call-accept-video"
          disabled={opening}
          onClick={() => session.accept(true)}
        >
          <CameraIcon />
        </IconButton>
      )}
    </div>
  )
}
