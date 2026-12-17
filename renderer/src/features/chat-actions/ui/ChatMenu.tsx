import { chatKnown, markChatRead, pinChat, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { CameraIcon, ContextMenu, DoubleCheckIcon, ErrorText, InfoIcon, LeaveIcon, MenuItem, PhoneIcon, PinIcon, UnpinIcon } from '@/shared/ui'
import s from './ChatMenu.module.css'

// Что из меню делает открытый чат: позвонить, позвонить с видео, показать сведения, спросить «Выйти из группы?»
export type ChatAction = 'call' | 'video' | 'info' | 'leave'

interface Props {
  chat: ChatInfo
  // Где открыть меню: точка в окне
  x: number
  y: number
  // Можно ли сейчас позвонить (canCallIn) и писать в чат (canWriteIn)
  canCall: boolean
  canWrite: boolean
  // Звонок, сведения и выход делает сам чат: он откроется и сделает это, как из своей шапки
  onAction: (action: ChatAction) => void
  onClose: () => void
}

// Меню чата по правой кнопке мыши. Закрепить и «прочитано» меню делает само, остальное — открытый чат.
// У группы звонок только голосом, как и в шапке; видео включают уже в звонке
export function ChatMenu({ chat, x, y, canCall, canWrite, onAction, onClose }: Props) {
  const { busy, error, run } = useAction()
  const group = chat.group !== null
  // Ключ для закрепления — собеседник; пока он неизвестен, закреплять нечего
  const pinnable = group || chat.peer !== null
  const act = (action: ChatAction) => () => {
    onClose()
    onAction(action)
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose} data-testid="chat-menu" data-chat-id={chat.id}>
      <MenuItem icon={<PhoneIcon />} label="Позвонить" disabled={!canCall} data-testid="chat-menu-call" onClick={act('call')} />
      {!group && <MenuItem icon={<CameraIcon />} label="Видеозвонок" disabled={!canCall} data-testid="chat-menu-video" onClick={act('video')} />}
      <MenuItem
        icon={<InfoIcon />}
        label={group ? 'Сведения о группе' : 'Сведения о собеседнике'}
        disabled={!chatKnown(chat)}
        data-testid="chat-menu-info"
        onClick={act('info')}
      />
      {pinnable && (
        <MenuItem
          icon={chat.pinned !== null ? <UnpinIcon /> : <PinIcon />}
          label={chat.pinned !== null ? 'Открепить' : 'Закрепить вверху'}
          title="На всех ваших устройствах"
          disabled={busy}
          data-testid="chat-menu-pin"
          onClick={() => run(() => pinChat(chat.id, chat.pinned === null), onClose)}
        />
      )}
      {chat.unread > 0 && (
        <MenuItem
          icon={<DoubleCheckIcon size={24} />}
          label="Отметить прочитанным"
          title="Только на этом устройстве"
          disabled={busy}
          data-testid="chat-menu-read"
          onClick={() => run(() => markChatRead(chat.id), onClose)}
        />
      )}
      {group && canWrite && <MenuItem icon={<LeaveIcon />} tone="danger" label="Выйти из группы…" data-testid="chat-menu-leave" onClick={act('leave')} />}
      {error !== null && (
        <ErrorText className={s.error} data-testid="chat-menu-error">
          {error}
        </ErrorText>
      )}
    </ContextMenu>
  )
}
