import { CameraPicker, hasVideo, MicrophonePicker, type CallSession, type CallSessionState } from '@/features/call'
import { ChatAvatar, chatTitle, type ChatInfo } from '@/entities/chat'
import { Clickable, CloseIcon, ErrorText, ExpandIcon, IconButton, LiveVideo, Popover, Text } from '@/shared/ui'
import { callStatus } from '../lib/status'
import { useNow } from '../lib/useNow'
import { useScreenAwake } from '../lib/useScreenAwake'
import { CallControls } from './CallControls'
import s from './CallPanel.module.css'

interface Props {
  // Чат, в котором звонят
  chat: ChatInfo
  state: CallSessionState
  session: CallSession
}

// Плашка звонка поверх окна: кто, что происходит и кнопки. Окно под ней работает: во время разговора
// можно читать и писать. Если включена чья-то камера, картинка стоит здесь же, маленькой; крупно её
// показывает CallStage
export function CallPanel({ chat, state, session }: Props) {
  const { call, opening, line, since, error, mic, camera, picture, canVideo } = state
  const stage = call === null ? (opening ? 'opening' : 'refused') : call.stage
  const over = stage === 'ended' || stage === 'refused'
  // Собеседник, а пока его камера выключена — своя картинка: видно, что камера работает
  const shown = picture ?? camera.stream
  const now = useNow(since)
  useScreenAwake(hasVideo(state))

  // Пока устройство не нужно, о нём не спрашиваем. Микрофон нужен, когда включён или когда включить не получилось,
  // камера — когда не включилась. С картинкой плашка держится поменьше: там выбирают, показав видео крупно
  const cameraPicker = camera.failed && camera.devices.length > 0 && stage !== 'ended'
  const micPicker =
    shown === null && !camera.failed && mic.devices.length > 0 && stage !== 'ended' && (mic.on || error !== null || stage === 'refused')

  return (
    <Popover
      className={s.root}
      role="region"
      aria-label="Звонок"
      data-testid="call-panel"
      data-chat-id={chat.id}
      data-stage={stage}
      data-line={line}
      data-reason={call === null || call.reason === null ? 'none' : call.reason}
    >
      {shown !== null && (
        <Clickable className={s.video} title="Показать крупно" data-testid="call-small-video" onClick={session.expand}>
          <LiveVideo className={s.picture} stream={shown} mirrored={picture === null} fit="cover" data-testid="call-picture" />
        </Clickable>
      )}

      <div className={s.head}>
        <ChatAvatar chat={chat} size={44} />
        <div className={s.about}>
          <Text as="div" size="l" weight="bold" truncate data-testid="call-title">
            {chatTitle(chat)}
          </Text>
          <Text as="div" tone="muted" data-testid="call-status">
            {callStatus(state, now)}
          </Text>
        </div>
        {over && (
          <IconButton label="Закрыть" size="s" data-testid="call-close" onClick={session.dismiss}>
            <CloseIcon size={16} />
          </IconButton>
        )}
      </div>

      {error !== null && (
        <ErrorText className={s.part} data-testid="call-error">
          {error}
        </ErrorText>
      )}

      {stage === 'active' && call !== null && call.video && canVideo === false && (
        <Text as="div" tone="muted" className={s.part} data-testid="call-no-video">
          У собеседника старая версия Kot: видео она не умеет. Звонок остался голосовым
        </Text>
      )}

      {cameraPicker && <CameraPicker className={s.part} camera={camera} onChoose={session.chooseCamera} />}
      {micPicker && <MicrophonePicker className={s.part} mic={mic} level={session.micLevel} onChoose={session.chooseMic} />}

      {!over && (
        <CallControls className={s.part} state={state} session={session}>
          {shown !== null && (
            <IconButton label="Показать крупно" filled size="l" data-testid="call-expand" onClick={session.expand}>
              <ExpandIcon />
            </IconButton>
          )}
        </CallControls>
      )}
    </Popover>
  )
}
