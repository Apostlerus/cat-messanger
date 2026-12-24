import { useState } from 'react'
import { canEraseIn, chatKnown, chatTitle, isGroup, isSaved, markChatRead, NOTIFY_HINT, notifyLevel, notifyOptions, pinChat, setChatNotify, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { EraseQuestion, LeaveQuestion } from '~/features/manage-group'
import { ErrorText, MenuRow, OptionRow, Sheet, Text } from '~/shared/ui'

interface Props {
  chat: ChatInfo
  // Можно ли писать в чат с этого устройства: выйти из группы может только тот, кто в ней пишет
  canWrite: boolean
  onInfo: () => void
  onClose: () => void
}

// Меню чата по долгому нажатию, порядок тот же, что на компьютере: частое вверху. «Выйти из группы» и «Удалить группу» спрашивают «точно?» здесь же, в той же панели;
// в ней же выбирают, о чём уведомлять
export function ChatMenu({ chat, canWrite, onInfo, onClose }: Props) {
  const [ask, setAsk] = useState<'leave' | 'erase' | 'notify' | null>(null)
  const { busy, error, run } = useAction()
  if (ask === 'notify') {
    return (
      <Sheet title={t('Уведомления: {chatTitle}', { chatTitle: chatTitle(chat) })} onClose={onClose} testID="chat-notify">
        {notifyOptions(chat).map(({ level, title, hint }) => (
          <OptionRow
            key={level}
            icon={level === 'none' ? 'BellOff' : 'Bell'}
            label={title}
            note={hint}
            selected={level === chat.notify}
            disabled={busy}
            testID={'notify-' + level}
            onPress={() => (level === chat.notify ? onClose() : run(() => setChatNotify(chat.id, level), onClose))}
          />
        ))}
        <Text size="s" tone="muted">
          {NOTIFY_HINT}
        </Text>
        {error !== null && <ErrorText>{error}</ErrorText>}
      </Sheet>
    )
  }
  if (ask !== null) {
    return (
      <Sheet title={chatTitle(chat)} onClose={onClose} testID="chat-menu">
        {ask === 'leave' ? <LeaveQuestion chat={chat} onLeft={onClose} onCancel={onClose} /> : <EraseQuestion chat={chat} onErased={onClose} onCancel={onClose} />}
      </Sheet>
    )
  }
  return (
    <Sheet title={chatTitle(chat)} onClose={onClose} testID="chat-menu">
      {chat.unread > 0 && (
        <MenuRow icon="DoubleCheck" label={t('Отметить прочитанным')} note={t('Только на этом устройстве')} disabled={busy} testID="chat-menu-read" onPress={() => run(() => markChatRead(chat.id), onClose)} />
      )}
      {(isGroup(chat) || chat.peer !== null) && (
        <MenuRow
          icon={chat.pinned !== null ? 'Unpin' : 'Pin'}
          label={chat.pinned !== null ? t('Открепить') : t('Закрепить вверху')}
          note={t('На всех ваших устройствах')}
          disabled={busy}
          testID="chat-menu-pin"
          onPress={() => run(() => pinChat(chat.id, chat.pinned === null), onClose)}
        />
      )}
      {!isSaved(chat) && (isGroup(chat) || chat.peer !== null) && (
        <MenuRow icon={chat.notify === 'all' ? 'Bell' : 'BellOff'} label={t('Уведомления…')} note={notifyLevel(chat)} testID="chat-menu-notify" onPress={() => setAsk('notify')} />
      )}
      {!isSaved(chat) && (
        <MenuRow
          icon="Info"
          label={isGroup(chat) ? t('Сведения о группе') : t('Сведения о собеседнике')}
          disabled={!chatKnown(chat)}
          testID="chat-menu-info"
          onPress={() => {
            onClose()
            onInfo()
          }}
        />
      )}
      {isGroup(chat) && canWrite && <MenuRow icon="Leave" tone="danger" label={t('Выйти из группы…')} testID="chat-menu-leave" onPress={() => setAsk('leave')} />}
      {canEraseIn(chat) && <MenuRow icon="Trash" tone="danger" label={t('Удалить группу…')} testID="chat-menu-erase" onPress={() => setAsk('erase')} />}
      {error !== null && <ErrorText>{error}</ErrorText>}
    </Sheet>
  )
}
