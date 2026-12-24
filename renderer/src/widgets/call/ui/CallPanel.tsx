import { CameraPicker, hasVideo, MicrophonePicker, type CallSession, type CallSessionState } from '@/features/call'
import { ChatAvatar, chatTitle, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { Button, Clickable, CloseIcon, cx, ErrorText, ExpandIcon, GroupIcon, IconButton, LiveVideo, Popover, Text } from '@/shared/ui'
import { shownTitle } from '../lib/member'
import { callStatus } from '../lib/status'
import { useNow } from '../lib/useNow'
import { useScreenAwake } from '../lib/useScreenAwake'
import { CallControls } from './CallControls'
import { CallMembers } from './CallMembers'
import s from './CallPanel.module.css'

interface Props {
  // Чат, в котором звонят; null — групповой звонок, который собрали мы
  chat: ChatInfo | null
  // Свои чаты: по ним узнаём людей в групповом звонке
  chats: ChatInfo[]
  state: CallSessionState
  session: CallSession
  // Открыт выбор, кого добавить: плашка уходит под него, иначе закрыла бы часть списка
  behind: boolean
  // Позвать в разговор ещё людей
  onAdd: () => void
  // Выбрать, какой экран или окно показать
  onScreen: () => void
}

// Плашка звонка поверх окна: кто, что происходит и кнопки. Окно под ней работает: во время разговора
// можно читать и писать. Если включена чья-то камера, картинка стоит здесь же, маленькой; крупно её
// показывает CallStage. У группового звонка здесь же список людей
export function CallPanel({ chat, chats, state, session, behind, onAdd, onScreen }: Props) {
  const { call, opening, line, since, error, mic, camera, screen, picture, pictureScreen, canVideo } = state
  const stage = call === null ? (opening ? 'opening' : 'refused') : call.stage
  const over = stage === 'ended' || stage === 'refused'
  // Собеседник, а пока его камера выключена — своя картинка: видно, что камера работает
  const shown = picture ?? camera.stream
  const now = useNow(since)
  // Группа собрана нами или нас в неё позвали
  const grouped = chat === null || (call !== null && call.group !== null)
  // Звонок из группы называется, как она сама, а у звонка вдвоём и у входящего — название чата
  const named = chat !== null && (!grouped || stage === 'incoming' || (call !== null && call.group !== null && call.group.room))
  // Из этого звонка вышли или в него не успели, а он ещё идёт
  const back = stage === 'ended' && call !== null ? state.going.find((one) => one.call === call.id) : undefined
  useScreenAwake(hasVideo(state))

  // Пока устройство не нужно, о нём не спрашиваем. Микрофон нужен, когда включён или когда включить не получилось,
  // камера — когда не включилась. С картинкой плашка держится поменьше: там выбирают, показав видео крупно
  const cameraPicker = camera.failed && camera.devices.length > 0 && stage !== 'ended'
  const micPicker =
    shown === null && !camera.failed && mic.devices.length > 0 && stage !== 'ended' && (mic.on || error !== null || stage === 'refused')

  return (
    <Popover
      className={cx(s.root, grouped && s.group, behind && s.behind)}
      // Плашка стоит поверх окон: с клавиатуры до неё можно дойти и из них (shared/ui/lib/layers.ts)
      data-layer="call"
      role="region"
      aria-label={t('Звонок')}
      data-testid="call-panel"
      data-chat-id={chat === null ? '' : chat.id}
      data-group={grouped}
      data-stage={stage}
      data-line={line}
      data-reason={call === null || call.reason === null ? 'none' : call.reason}
    >
      {shown !== null && (
        // «Показать крупно» — в углу видео, а не в ряду кнопок: с кнопкой показа экрана шестая в ряд не помещается
        <div className={s.video}>
          <Clickable className={s.view} title={t('Показать крупно')} data-testid="call-small-video" onClick={session.expand}>
            <LiveVideo className={s.picture} stream={shown} mirrored={picture === null} fit={picture !== null && pictureScreen ? 'contain' : 'cover'} data-testid="call-picture" />
          </Clickable>
          <IconButton className={s.expand} label={t('Показать крупно')} tone="scrim" data-testid="call-expand" onClick={session.expand}>
            <ExpandIcon />
          </IconButton>
        </div>
      )}

      <div className={s.head}>
        {named ? <ChatAvatar chat={chat} size={44} /> : <GroupIcon size={36} />}
        <div className={s.about}>
          <Text as="div" size="l" weight="bold" truncate data-testid="call-title">
            {named ? chatTitle(chat) : t('Групповой звонок')}
          </Text>
          <Text as="div" tone="muted" data-testid="call-status">
            {callStatus(state, now)}
          </Text>
        </div>
        {over && (
          <IconButton label={t('Закрыть')} size="s" data-testid="call-close" onClick={session.dismiss}>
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
          {t('У собеседника старая версия Kot: видео она не умеет. Звонок остался голосовым')}
        </Text>
      )}

      {picture !== null && pictureScreen && !over && !grouped && (
        <Text as="div" tone="muted" className={s.part} data-testid="call-screen-note">
          {t('Собеседник показывает экран')}
        </Text>
      )}

      {grouped && picture !== null && !over && shownTitle(state, chats) !== '' && (
        <Text as="div" tone="muted" truncate className={s.part} data-testid="call-shown">
          {t('На видео: {shownTitle}', { shownTitle: shownTitle(state, chats) })}
        </Text>
      )}

      {screen.on && (
        <Text as="div" tone="muted" truncate className={s.part} data-testid="call-sharing">
          {t('Вы показываете: {name}', { name: screen.name })}
        </Text>
      )}

      {state.videoDropped && stage === 'active' && (
        <Text as="div" tone="muted" className={s.part} data-testid="call-video-dropped">
          {t('Камеры выключились: у того, кто держит звонок, старая версия Kot, и видео в группе она не умеет')}
        </Text>
      )}

      {grouped && <CallMembers className={s.part} state={state} session={session} chats={chats} />}

      {cameraPicker && <CameraPicker className={s.part} camera={camera} onChoose={session.chooseCamera} />}
      {micPicker && <MicrophonePicker className={s.part} mic={mic} level={session.micLevel} onChoose={session.chooseMic} />}

      {!over && (
        <CallControls className={s.part} state={state} session={session} onAdd={onAdd} onScreen={onScreen} />
      )}

      {back !== undefined && (
        <div className={s.action}>
          <Button data-testid="call-back" onClick={() => session.join(back)}>
            {call !== null && call.reason === 'missed' ? t('Войти') : t('Вернуться')}
          </Button>
        </div>
      )}
    </Popover>
  )
}
