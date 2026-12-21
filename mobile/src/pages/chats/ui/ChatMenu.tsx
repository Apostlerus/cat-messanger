import { useState } from 'react'
import { canEraseIn, chatKnown, chatTitle, isGroup, isSaved, markChatRead, pinChat, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { EraseQuestion, LeaveQuestion } from '~/features/manage-group'
import { ErrorText, MenuRow, Sheet } from '~/shared/ui'

interface Props {
  chat: ChatInfo
  // Можно ли писать в чат с этого устройства: выйти из группы может только тот, кто в ней пишет
  canWrite: boolean
  onInfo: () => void
  onClose: () => void
}

// Меню чата по долгому нажатию. «Выйти из группы» и «Удалить группу» спрашивают «точно?» здесь же, в той же панели
export function ChatMenu({ chat, canWrite, onInfo, onClose }: Props) {
  const [ask, setAsk] = useState<'leave' | 'erase' | null>(null)
  const { busy, error, run } = useAction()
  if (ask !== null) {
    return (
      <Sheet title={chatTitle(chat)} onClose={onClose} testID="chat-menu">
        {ask === 'leave' ? <LeaveQuestion chat={chat} onLeft={onClose} onCancel={onClose} /> : <EraseQuestion chat={chat} onErased={onClose} onCancel={onClose} />}
      </Sheet>
    )
  }
  return (
    <Sheet title={chatTitle(chat)} onClose={onClose} testID="chat-menu">
      {!isSaved(chat) && (
        <MenuRow
          icon="Info"
          label={isGroup(chat) ? 'Сведения о группе' : 'Сведения о собеседнике'}
          disabled={!chatKnown(chat)}
          onPress={() => {
            onClose()
            onInfo()
          }}
        />
      )}
      {(isGroup(chat) || chat.peer !== null) && (
        <MenuRow
          icon={chat.pinned !== null ? 'Unpin' : 'Pin'}
          label={chat.pinned !== null ? 'Открепить' : 'Закрепить вверху'}
          note="На всех ваших устройствах"
          disabled={busy}
          testID="chat-menu-pin"
          onPress={() => run(() => pinChat(chat.id, chat.pinned === null), onClose)}
        />
      )}
      {chat.unread > 0 && <MenuRow icon="DoubleCheck" label="Отметить прочитанным" note="Только на этом устройстве" disabled={busy} onPress={() => run(() => markChatRead(chat.id), onClose)} />}
      {isGroup(chat) && canWrite && <MenuRow icon="Leave" tone="danger" label="Выйти из группы…" testID="chat-menu-leave" onPress={() => setAsk('leave')} />}
      {canEraseIn(chat) && <MenuRow icon="Trash" tone="danger" label="Удалить группу…" testID="chat-menu-erase" onPress={() => setAsk('erase')} />}
      {error !== null && <ErrorText>{error}</ErrorText>}
    </Sheet>
  )
}
