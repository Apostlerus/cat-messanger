import { chatTitle, saveTab, type ChatInfo, type TabParting } from '@/entities/chat'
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
    <Dialog title="Убрать чат из вкладки?" onClose={onClose}>
      <div data-testid="tab-part-question">
        {last && (
          <p>
            «{rest.name}» — последняя из ваших вкладок, где есть чат «{chatTitle(chat)}». Чат никуда не денется: он останется во вкладке «Все».
          </p>
        )}
        {opens && <p>Других чатов для вкладки «{rest.name}» не выбрано, поэтому в ней будут все чаты, где есть новое.</p>}
      </div>
      {error !== null && <ErrorText data-testid="tab-part-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" data-testid="tab-part-cancel" onClick={onClose}>
          Отмена
        </Button>
        <Button data-testid="tab-part-confirm" disabled={busy} onClick={() => run(() => saveTab(rest), onClose)}>
          Убрать
        </Button>
      </DialogActions>
    </Dialog>
  )
}
