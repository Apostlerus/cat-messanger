import { NOTIFY_HINT, notifyOptions, setChatNotify, type ChatInfo, chatTitle } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { BellIcon, BellOffIcon, CheckIcon, Dialog, ErrorText, MenuItem, Text } from '@/shared/ui'

// О чём уведомлять в этом чате. Выбор действует сразу, окно закрывается
export function NotifyDialog({ chat, onClose }: { chat: ChatInfo; onClose: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <Dialog title={t('Уведомления: {chatTitle}', { chatTitle: chatTitle(chat) })} onClose={onClose}>
      <div role="radiogroup" aria-label={t('О чём уведомлять')} data-testid="notify-options">
        {notifyOptions(chat).map(({ level, title, hint }) => (
          <MenuItem
            key={level}
            role="radio"
            aria-checked={level === chat.notify}
            icon={level === 'none' ? <BellOffIcon /> : <BellIcon />}
            label={title}
            hint={hint}
            trailing={level === chat.notify && <CheckIcon size={18} />}
            disabled={busy}
            data-testid="notify-option"
            data-level={level}
            onClick={() => (level === chat.notify ? onClose() : run(() => setChatNotify(chat.id, level), onClose))}
          />
        ))}
      </div>
      <Text tone="muted" size="s">
        {NOTIFY_HINT}
      </Text>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </Dialog>
  )
}
