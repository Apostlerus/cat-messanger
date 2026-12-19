import { chatKnown, chatTitle, isGroup, isSaved, markChatRead, pinChat, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { ErrorText, MenuRow, Sheet } from '~/shared/ui'

// Меню чата по долгому нажатию
export function ChatMenu({ chat, onInfo, onClose }: { chat: ChatInfo; onInfo: () => void; onClose: () => void }) {
  const { busy, error, run } = useAction()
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
      {error !== null && <ErrorText>{error}</ErrorText>}
    </Sheet>
  )
}
