import { useEffect, useState } from 'react'
import { MicrophonePicker, type VoiceCall, type VoiceCallState } from '@/features/voice-call'
import { ChatAvatar, chatTitle, type ChatInfo } from '@/entities/chat'
import { CloseIcon, ErrorText, HangUpIcon, IconButton, MicIcon, MicOffIcon, PhoneIcon, Popover, Text } from '@/shared/ui'
import { callStatus } from '../lib/status'
import s from './CallPanel.module.css'

interface Props {
  // Чат, в котором звонят
  chat: ChatInfo
  state: VoiceCallState
  voice: VoiceCall
}

// Плашка звонка поверх окна: кто, что происходит и кнопки. Окно под ней работает: во время разговора
// можно читать и писать
export function CallPanel({ chat, state, voice }: Props) {
  const { call, opening, line, since, muted, error, mic } = state
  const stage = call === null ? (opening ? 'opening' : 'refused') : call.stage
  const over = stage === 'ended' || stage === 'refused'
  // Пока микрофон не нужен, о нём не спрашиваем. Нужен, когда включён или когда включить не получилось
  const picker = mic.devices.length > 0 && stage !== 'ended' && (mic.on || error !== null || stage === 'refused')

  // Время разговора идёт раз в секунду
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (since === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [since])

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
          <IconButton label="Закрыть" size="s" data-testid="call-close" onClick={voice.dismiss}>
            <CloseIcon size={16} />
          </IconButton>
        )}
      </div>

      {error !== null && (
        <ErrorText className={s.error} data-testid="call-error">
          {error}
        </ErrorText>
      )}

      {picker && <MicrophonePicker className={s.mic} mic={mic} level={voice.micLevel} onChoose={voice.chooseMic} />}

      {!over && (
        <div className={s.buttons}>
          {stage === 'active' && (
            <IconButton
              label={muted ? 'Включить микрофон' : 'Выключить микрофон'}
              tone={muted ? 'accent' : 'neutral'}
              filled
              size="l"
              aria-pressed={muted}
              data-testid="call-mute"
              onClick={voice.toggleMute}
            >
              {muted ? <MicOffIcon /> : <MicIcon />}
            </IconButton>
          )}
          <IconButton label={stage === 'incoming' ? 'Отклонить' : 'Завершить'} tone="danger" size="l" data-testid="call-end" onClick={voice.end}>
            <HangUpIcon />
          </IconButton>
          {stage === 'incoming' && (
            <IconButton label="Ответить" tone="success" size="l" data-testid="call-accept" disabled={opening} onClick={voice.accept}>
              <PhoneIcon />
            </IconButton>
          )}
        </div>
      )}
    </Popover>
  )
}
