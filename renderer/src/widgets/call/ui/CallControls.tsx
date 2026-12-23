import { type ReactNode } from 'react'
import { type CallSession, type CallSessionState } from '@/features/call'
import { t } from '@/shared/lang'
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
// Экран показывают на месте камеры: включили одно — другое выключилось. В групповом звонке камера и экран есть,
// когда начался разговор и держащий умеет видео в группе; людей добавляет только он. Звонок из группы с уходом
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
  // Кто не умеет видео: собеседник или, в группе, тот, кто держит звонок
  const old = group === null ? t('У собеседника старая версия Kot, видео она не умеет') : t('У того, кто держит звонок, старая версия Kot: видео в группе она не умеет')
  // В группе камера и экран — только в идущем разговоре: до ответа неизвестно, умеет ли держащий видео
  const cameraHere = stage !== null && !incoming && (group === null || stage === 'active')
  return (
    <div className={cx(s.root, className)}>
      {stage === 'active' && (
        <IconButton
          label={muted ? t('Включить микрофон') : t('Выключить микрофон')}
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
      {cameraHere && (
        <IconButton
          label={canVideo === false ? old : camera.on ? t('Выключить камеру') : t('Включить камеру')}
          tone={camera.on ? 'accent' : idle}
          filled
          size="l"
          aria-pressed={camera.on}
          data-testid="call-camera"
          disabled={camera.opening || canVideo === false || (group !== null && canVideo !== true)}
          onClick={session.toggleCamera}
        >
          {camera.on ? <CameraIcon /> : <CameraOffIcon />}
        </IconButton>
      )}
      {stage === 'active' && (
        <IconButton
          label={canVideo === false ? old : screen.on ? t('Остановить показ экрана') : t('Показать экран')}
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
          label={hosting || call.canGroup ? t('Добавить людей') : t('У собеседника старая версия Kot, групповых звонков она не умеет')}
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
      <IconButton label={incoming ? t('Отклонить') : ending ? t('Завершить для всех') : group !== null ? t('Выйти из звонка') : t('Завершить')} tone="danger" size="l" data-testid="call-end" onClick={session.end}>
        <HangUpIcon />
      </IconButton>
      {incoming && (
        <IconButton
          label={withVideo ? t('Ответить голосом') : t('Ответить')}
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
          label={t('Ответить с видео')}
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
