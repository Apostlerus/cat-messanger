import { t } from '@/shared/lang'
import { Button, ErrorText, Row } from '~/shared/ui'

interface Props {
  busy: boolean
  error: string | null
  // Записывать пока нечего
  empty: boolean
  onSave: () => void
  onClose: () => void
}

// Низ любой из трёх форм: отказ, «Сохранить» и «Отмена»
export function FormActions({ busy, error, empty, onSave, onClose }: Props) {
  return (
    <>
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="card-save" disabled={busy || empty} onPress={onSave}>
          {t('Сохранить')}
        </Button>
        <Button variant="soft" disabled={busy} onPress={onClose}>
          {t('Отмена')}
        </Button>
      </Row>
    </>
  )
}
