import { useRef, useState } from 'react'
import { CameraPicker, MicrophonePicker, type CallSession, type CallSessionState } from '@/features/call'
import { ChatAvatar, chatTitle, type ChatInfo } from '@/entities/chat'
import { CollapseIcon, FullscreenExitIcon, FullscreenIcon, IconButton, LiveVideo, Pill, Popover, SettingsIcon, Stage } from '@/shared/ui'
import { callStatus } from '../lib/status'
import { useFullscreen } from '../lib/useFullscreen'
import { useNow } from '../lib/useNow'
import { useScreenAwake } from '../lib/useScreenAwake'
import { CallControls } from './CallControls'
import s from './CallStage.module.css'

interface Props {
  chat: ChatInfo
  state: CallSessionState
  session: CallSession
  onAdd: () => void
  onScreen: () => void
}

// Видео звонка крупно, на месте переписки: собеседник во всё место, своя картинка в углу. Список чатов слева
// работает; чтобы читать и писать, видео сворачивают в плашку (CallPanel). Картинку собеседника можно открыть
// во весь монитор: так читают мелкий текст, когда он показывает экран
export function CallStage({ chat, state, session, onAdd, onScreen }: Props) {
  const { call, line, since, error, mic, camera, screen, picture, pictureScreen } = state
  const [settings, setSettings] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const fullscreen = useFullscreen(root)
  const now = useNow(since)
  useScreenAwake(true)

  const stage = call === null ? 'opening' : call.stage
  const own = camera.stream
  // Пока разговор не начался, человек видит крупно себя: так он проверит, что в кадре. О камере собеседника
  // до этого ничего не известно
  const alone = picture === null && since === null && own !== null
  const large = alone ? own : picture

  return (
    <Stage
      ref={root}
      className={s.root}
      role="region"
      aria-label="Видеозвонок"
      data-testid="call-stage"
      data-chat-id={chat.id}
      data-stage={stage}
      data-line={line}
      data-reason="none"
    >
      {large !== null ? (
        <LiveVideo className={s.large} stream={large} mirrored={alone} data-testid="call-picture" />
      ) : (
        <div className={s.hidden}>
          <ChatAvatar chat={chat} size={96} />
          <Pill data-testid="call-picture-off">Камера собеседника выключена</Pill>
        </div>
      )}

      <div className={s.top}>
        <div className={s.about}>
          <Pill size="m" className={s.title} data-testid="call-title">
            {chatTitle(chat)}
          </Pill>
          <Pill weight="normal" data-testid="call-status">
            {callStatus(state, now)}
          </Pill>
          {error !== null && (
            <Pill weight="normal" data-testid="call-error">
              {error}
            </Pill>
          )}
          {mic.on && mic.silent && !settings && <Pill weight="normal">Микрофон молчит: вас не слышно</Pill>}
          {picture !== null && pictureScreen && (
            <Pill weight="normal" data-testid="call-screen-note">
              Собеседник показывает экран
            </Pill>
          )}
          {screen.on && (
            <Pill weight="normal" data-testid="call-sharing">
              Вы показываете: {screen.name}
            </Pill>
          )}
        </div>
        <div className={s.corner}>
          {picture !== null && (
            <IconButton
              label={fullscreen.full ? 'Выйти из полноэкранного режима' : 'Во весь экран'}
              tone="scrim"
              aria-pressed={fullscreen.full}
              data-testid="call-fullscreen"
              onClick={fullscreen.toggle}
            >
              {fullscreen.full ? <FullscreenExitIcon /> : <FullscreenIcon />}
            </IconButton>
          )}
          <IconButton label="Свернуть в плашку" tone="scrim" data-testid="call-collapse" onClick={session.collapse}>
            <CollapseIcon />
          </IconButton>
        </div>
      </div>

      {own !== null && !alone && <LiveVideo className={s.own} stream={own} mirrored fit="cover" data-testid="call-own-picture" />}

      <div className={s.bottom}>
        {settings && (
          <Popover className={s.settings} data-testid="call-settings">
            {camera.devices.length > 0 && <CameraPicker camera={camera} onChoose={session.chooseCamera} />}
            {mic.devices.length > 0 && <MicrophonePicker mic={mic} level={session.micLevel} onChoose={session.chooseMic} />}
          </Popover>
        )}
        <CallControls state={state} session={session} onVideo onAdd={onAdd} onScreen={onScreen}>
          <IconButton
            label="Микрофон и камера"
            tone={settings ? 'accent' : 'scrim'}
            filled
            size="l"
            aria-pressed={settings}
            data-testid="call-settings-button"
            onClick={() => setSettings(!settings)}
          >
            <SettingsIcon />
          </IconButton>
        </CallControls>
      </div>
    </Stage>
  )
}
