import { useRef, useState } from 'react'
import { CameraPicker, MicrophonePicker, type CallSession, type CallSessionState } from '@/features/call'
import { ChatAvatar, chatTitle, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { CollapseIcon, FullscreenExitIcon, FullscreenIcon, GroupIcon, IconButton, LiveVideo, Pill, Popover, SettingsIcon, Stage } from '@/shared/ui'
import { shownTitle } from '../lib/member'
import { callStatus } from '../lib/status'
import { useFullscreen } from '../lib/useFullscreen'
import { useNow } from '../lib/useNow'
import { useScreenAwake } from '../lib/useScreenAwake'
import { CallControls } from './CallControls'
import { CallFaces } from './CallFaces'
import s from './CallStage.module.css'

interface Props {
  // Чат, в котором звонят; null — групповой звонок, который собрали мы
  chat: ChatInfo | null
  // Свои чаты: по ним узнаём людей в групповом звонке
  chats: ChatInfo[]
  state: CallSessionState
  session: CallSession
  onAdd: () => void
  onScreen: () => void
}

// Видео звонка крупно, на месте переписки: собеседник во всё место, своя картинка в углу. Список чатов слева
// работает; чтобы читать и писать, видео сворачивают в плашку (CallPanel). Картинку собеседника можно открыть
// во весь монитор: так читают мелкий текст, когда он показывает экран.
// В групповом звонке крупно чей-то показ экрана или камера того, кто говорил последним; подписано, чья это
// картинка. Люди звонка — кружками над кнопками
export function CallStage({ chat, chats, state, session, onAdd, onScreen }: Props) {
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
  const grouped = call !== null && call.group !== null
  // Звонок из группы называется, как она сама, а у звонка вдвоём — как чат
  const named = chat !== null && (!grouped || call!.group!.room)
  // Чья картинка стоит крупно в группе
  const shown = grouped ? shownTitle(state, chats) : ''

  return (
    <Stage
      ref={root}
      className={s.root}
      role="region"
      aria-label={t('Видеозвонок')}
      data-testid="call-stage"
      data-chat-id={chat === null ? '' : chat.id}
      data-group={grouped}
      data-stage={stage}
      data-line={line}
      data-reason="none"
    >
      {large !== null ? (
        <LiveVideo className={s.large} stream={large} mirrored={alone} data-testid="call-picture" />
      ) : (
        <div className={s.hidden}>
          {named ? <ChatAvatar chat={chat!} size={96} /> : <GroupIcon size={72} />}
          <Pill data-testid="call-picture-off">{grouped ? t('Камеры остальных выключены') : t('Камера собеседника выключена')}</Pill>
        </div>
      )}

      <div className={s.top}>
        <div className={s.about}>
          <Pill size="m" className={s.title} data-testid="call-title">
            {named ? chatTitle(chat) : t('Групповой звонок')}
          </Pill>
          <Pill weight="normal" data-testid="call-status">
            {callStatus(state, now)}
          </Pill>
          {error !== null && (
            <Pill weight="normal" data-testid="call-error">
              {error}
            </Pill>
          )}
          {mic.on && mic.silent && !settings && <Pill weight="normal">{t('Микрофон молчит: вас не слышно')}</Pill>}
          {picture !== null && pictureScreen && !grouped && (
            <Pill weight="normal" data-testid="call-screen-note">
              {t('Собеседник показывает экран')}
            </Pill>
          )}
          {shown !== '' && (
            <Pill weight="normal" data-testid="call-shown">
              {shown}
            </Pill>
          )}
          {screen.on && (
            <Pill weight="normal" data-testid="call-sharing">
              {t('Вы показываете: {name}', { name: screen.name })}
            </Pill>
          )}
        </div>
        <div className={s.corner}>
          {picture !== null && (
            <IconButton
              label={fullscreen.full ? t('Выйти из полноэкранного режима') : t('Во весь экран')}
              tone="scrim"
              aria-pressed={fullscreen.full}
              data-testid="call-fullscreen"
              onClick={fullscreen.toggle}
            >
              {fullscreen.full ? <FullscreenExitIcon /> : <FullscreenIcon />}
            </IconButton>
          )}
          <IconButton label={t('Свернуть в плашку')} tone="scrim" data-testid="call-collapse" onClick={session.collapse}>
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
        {grouped && <CallFaces state={state} chats={chats} />}
        <CallControls className={s.controls} state={state} session={session} onVideo onAdd={onAdd} onScreen={onScreen}>
          <IconButton
            label={t('Микрофон и камера')}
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
