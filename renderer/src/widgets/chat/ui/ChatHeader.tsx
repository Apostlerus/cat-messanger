import { CallButton } from '@/features/call'
import { chatKnown, chatStatus, isSaved, chatTitle, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { Bar, Clickable, IconButton, InfoIcon, SearchIcon, Text } from '@/shared/ui'
import s from './ChatHeader.module.css'

interface Props {
  chat: ChatInfo
  // Можно ли сейчас позвонить
  canCall: boolean
  onCall: (video: boolean) => void
  // Открыть сведения о собеседнике или о группе
  onContact: () => void
  // Открыть поиск по этому чату
  onSearch: () => void
}

// Шапка чата: название и состояние, справа «Поиск по чату», «Позвонить», «Позвонить с видео» и «Сведения о собеседнике».
// Нажатие на название тоже открывает сведения. У «Сохранённых» справа только поиск. У группы звонок начинается голосом: видео включают уже в звонке
export function ChatHeader({ chat, canCall, onCall, onContact, onSearch }: Props) {
  // Пока данные чата не получены, собеседник неизвестен и показать о нём нечего
  const saved = isSaved(chat)
  const known = chatKnown(chat) && !saved
  const info = chat.group !== null ? t('Сведения о группе') : t('Сведения о собеседнике')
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
      <IconButton label={t('Поиск по чату (Ctrl+F)')} data-testid="chat-find-open" onClick={onSearch}>
        <SearchIcon />
      </IconButton>
      {!saved && <CallButton disabled={!canCall} onClick={() => onCall(false)} />}
      {chat.group === null && <CallButton video disabled={!canCall} onClick={() => onCall(true)} />}
      {!saved && (
        <IconButton label={info} data-testid="chat-info" disabled={!known} onClick={onContact}>
          <InfoIcon />
        </IconButton>
      )}
    </Bar>
  )
}
