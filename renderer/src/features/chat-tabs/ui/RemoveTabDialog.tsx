import { removeTab, type CustomTab } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText } from '@/shared/ui'

interface Props {
  tab: CustomTab
  onClose: () => void
  onRemoved: () => void
}

// Удалить свою вкладку: вопрос «точно?»
export function RemoveTabDialog({ tab, onClose, onRemoved }: Props) {
  const { busy, error, run } = useAction()
  return (
    <Dialog title={'Удалить вкладку «' + tab.name + '»?'} onClose={onClose}>
      <p data-testid="tab-remove-question">Чаты из неё никуда не денутся: они останутся во вкладке «Все». Вкладка пропадёт на всех ваших устройствах.</p>
      {error !== null && <ErrorText data-testid="tab-remove-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" data-testid="tab-remove-cancel" onClick={onClose}>
          Отмена
        </Button>
        <Button variant="danger" data-testid="tab-remove-confirm" disabled={busy} onClick={() => run(() => removeTab(tab.id), onRemoved)}>
          Удалить
        </Button>
      </DialogActions>
    </Dialog>
  )
}
