import { CallButton } from '@/features/call'
import { chatStatus, chatTitle, type ChatInfo } from '@/entities/chat'
import { Bar, Clickable, IconButton, InfoIcon, Text } from '@/shared/ui'
import s from './ChatHeader.module.css'

interface Props {
  chat: ChatInfo
  // Можно ли сейчас позвонить
  canCall: boolean
  onCall: (video: boolean) => void
  // Открыть сведения о собеседнике
  onContact: () => void
}

// Шапка чата: название и состояние, справа «Позвонить», «Позвонить с видео» и «Сведения о собеседнике».
// Нажатие на название тоже открывает сведения
export function ChatHeader({ chat, canCall, onCall, onContact }: Props) {
  // Пока данные чата не получены, собеседник неизвестен и показать о нём нечего
  const known = chat.peer !== null
  return (
    <Bar as="header" edge="bottom" height="bar" className={s.root}>
      <Clickable
        className={s.head}
        data-testid="chat-head"
        title={known ? 'Сведения о собеседнике' : ''}
        disabled={!known}
        onClick={onContact}
      >
        <Text as="span" size="l" weight="bold" truncate data-testid="chat-title">
          {chatTitle(chat)}
        </Text>
        <Text as="span" tone="muted" truncate data-testid="chat-state" data-state={chat.state}>
          {chatStatus(chat)}
        </Text>
      </Clickable>
      <CallButton disabled={!canCall} onClick={() => onCall(false)} />
      <CallButton video disabled={!canCall} onClick={() => onCall(true)} />
      <IconButton label="Сведения о собеседнике" data-testid="chat-info" disabled={!known} onClick={onContact}>
        <InfoIcon />
      </IconButton>
    </Bar>
  )
}
