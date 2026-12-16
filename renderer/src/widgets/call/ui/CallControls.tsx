import { type ReactNode } from 'react'
import { type CallSession, type CallSessionState } from '@/features/call'
import { AddPersonIcon, CameraIcon, CameraOffIcon, cx, HangUpIcon, IconButton, MicIcon, MicOffIcon, PhoneIcon, ScreenShareIcon, ScreenStopIcon } from '@/shared/ui'
import s from './CallControls.module.css'

interface Props {
  state: CallSessionState
  session: CallSession
  // Кнопки стоят поверх видео
  onVideo?: boolean
  // Позвать в разговор ещё людей
  onAdd: () => void
  // Выбрать, какой экран или окно показать
  onScreen: () => void
  // Ещё кнопки, перед «Завершить»
  children?: ReactNode
  className?: string
}

// Кнопки идущего звонка: микрофон, камера, показ экрана, завершить; у входящего — отклонить и ответить.
// Отвечают голосом или, если звонят с видео, с видео: сама камера не включается никогда.
// Экран показывают только в разговоре вдвоём, на месте камеры: включили одно — другое выключилось.
// В групповом звонке камеры нет, а людей добавляет только тот, кто его держит. Звонок из группы с уходом
// держащего не кончается: он переходит к другому
export function CallControls({ state, session, onVideo = false, onAdd, onScreen, children, className }: Props) {
  const { call, opening, muted, camera, screen, canVideo } = state
  const stage = call === null ? null : call.stage
  const incoming = stage === 'incoming'
  const withVideo = call !== null && call.video
  const idle = onVideo ? 'scrim' : 'neutral'
  const group = call === null ? null : call.group
  const hosting = group !== null && group.host
  // Держащий звонок из меню, уходя, кончает его для всех
  const ending = hosting && !group.room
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
      {stage !== null && !incoming && group === null && (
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
      {stage === 'active' && group === null && (
        <IconButton
          label={canVideo === false ? 'У собеседника старая версия Kot, видео она не умеет' : screen.on ? 'Остановить показ экрана' : 'Показать экран'}
          tone={screen.on ? 'accent' : idle}
          filled
          size="l"
          aria-pressed={screen.on}
          data-testid="call-screen"
          disabled={screen.opening || canVideo !== true}
          onClick={screen.on ? session.stopScreen : onScreen}
        >
          {screen.on ? <ScreenStopIcon /> : <ScreenShareIcon />}
        </IconButton>
      )}
      {call !== null && (hosting || (stage === 'active' && group === null)) && (
        <IconButton
          label={hosting || call.canGroup ? 'Добавить людей' : 'У собеседника старая версия Kot, групповых звонков она не умеет'}
          tone={idle}
          filled
          size="l"
          data-testid="call-add"
          disabled={!hosting && !call.canGroup}
          onClick={onAdd}
        >
          <AddPersonIcon />
        </IconButton>
      )}
      {children}
      <IconButton label={incoming ? 'Отклонить' : ending ? 'Завершить для всех' : group !== null ? 'Выйти из звонка' : 'Завершить'} tone="danger" size="l" data-testid="call-end" onClick={session.end}>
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
