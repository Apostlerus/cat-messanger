import { chatTitle, saveTab, type ChatInfo, type TabParting } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText } from '@/shared/ui'

interface Props {
  chat: ChatInfo
  parting: TabParting
  onClose: () => void
}

// Убрать чат из вкладки, когда об этом надо предупредить (leaveTab): вкладка у чата последняя, или после него
// во вкладку попадут все чаты с новым. В остальных случаях меню чата убирает его сразу
export function RemoveFromTabDialog({ chat, parting, onClose }: Props) {
  const { busy, error, run } = useAction()
  const { rest, last, opens } = parting
  return (
    <Dialog title={t('Убрать чат из вкладки?')} onClose={onClose}>
      <div data-testid="tab-part-question">
        {last && (
          <p>
            {t('«{name}» — последняя из ваших вкладок, где есть чат «{chatTitle}». Чат никуда не денется: он останется во вкладке «Все».', { name: rest.name, chatTitle: chatTitle(chat) })}
          </p>
        )}
        {opens && <p>{t('Других чатов для вкладки «{name}» не выбрано, поэтому в ней будут все чаты, где есть новое.', { name: rest.name })}</p>}
      </div>
      {error !== null && <ErrorText data-testid="tab-part-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" autoFocus data-testid="tab-part-cancel" onClick={onClose}>
          {t('Отмена')}
        </Button>
        <Button data-testid="tab-part-confirm" disabled={busy} onClick={() => run(() => saveTab(rest), onClose)}>
          {t('Убрать')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
