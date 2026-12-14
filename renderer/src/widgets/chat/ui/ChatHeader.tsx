import { CallButton } from '@/features/call'
import { chatStatus, chatTitle, type ChatInfo } from '@/entities/chat'
import { Bar, Clickable, IconButton, InfoIcon, Text } from '@/shared/ui'
import s from './ChatHeader.module.css'

interface Props {
  chat: ChatInfo
  // Можно ли сейчас позвонить
  canCall: boolean
  onCall: (video: boolean) => void
  // Открыть сведения о собеседнике или о группе
  onContact: () => void
}

// Шапка чата: название и состояние, справа «Позвонить», «Позвонить с видео» и «Сведения о собеседнике».
// Нажатие на название тоже открывает сведения. У группы кнопок звонка нет: звонить в неё пока нельзя
export function ChatHeader({ chat, canCall, onCall, onContact }: Props) {
  // Пока данные чата не получены, собеседник неизвестен и показать о нём нечего
  const known = chat.group !== null ? chat.group.people.length > 0 : chat.peer !== null
  const info = chat.group !== null ? 'Сведения о группе' : 'Сведения о собеседнике'
  return (
    <Bar as="header" edge="bottom" height="bar" className={s.root}>
      <Clickable
        className={s.head}
        data-testid="chat-head"
        title={known ? info : ''}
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
      {chat.group === null && (
        <>
          <CallButton disabled={!canCall} onClick={() => onCall(false)} />
          <CallButton video disabled={!canCall} onClick={() => onCall(true)} />
        </>
      )}
      <IconButton label={info} data-testid="chat-info" disabled={!known} onClick={onContact}>
        <InfoIcon />
      </IconButton>
    </Bar>
  )
}
