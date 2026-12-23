import { t } from '@/shared/lang'
import { Button, DialogActions, ErrorText } from '@/shared/ui'

interface Props {
  busy: boolean
  error: string | null
  // Записывать пока нечего
  empty: boolean
  onClose: () => void
}

// Низ любой из трёх форм: отказ, «Отмена» и «Сохранить»
export function FormActions({ busy, error, empty, onClose }: Props) {
  return (
    <>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" onClick={onClose}>
          {t('Отмена')}
        </Button>
        <Button type="submit" data-testid="card-save" disabled={busy || empty}>
          {t('Сохранить')}
        </Button>
      </DialogActions>
    </>
  )
}
