import { chatStatus, chatTitle, type ChatInfo } from '@/entities/chat'
import { Bar, Clickable, IconButton, InfoIcon, Text } from '@/shared/ui'
import s from './ChatHeader.module.css'

interface Props {
  chat: ChatInfo
  // Открыть сведения о собеседнике
  onContact: () => void
}

// Шапка чата: название и состояние. Нажатие на них и на кнопку справа открывает сведения о собеседнике
export function ChatHeader({ chat, onContact }: Props) {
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
      <IconButton label="Сведения о собеседнике" data-testid="chat-info" disabled={!known} onClick={onContact}>
        <InfoIcon />
      </IconButton>
    </Bar>
  )
}
