import { removeTab, type CustomTab } from '@/entities/chat'
import { t } from '@/shared/lang'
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
    <Dialog title={t('Удалить вкладку «{name}»?', { name: tab.name })} onClose={onClose}>
      <p data-testid="tab-remove-question">{t('Чаты из неё никуда не денутся: они останутся во вкладке «Все». Вкладка пропадёт на всех ваших устройствах.')}</p>
      {error !== null && <ErrorText data-testid="tab-remove-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" autoFocus data-testid="tab-remove-cancel" onClick={onClose}>
          {t('Отмена')}
        </Button>
        <Button variant="danger" data-testid="tab-remove-confirm" disabled={busy} onClick={() => run(() => removeTab(tab.id), onRemoved)}>
          {t('Удалить')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
