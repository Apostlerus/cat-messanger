import { useUpdate } from '@/features/apply-update'
import { t } from '@/shared/lang'
import { Button, Notice } from '~/shared/ui'
import { UpdateStatus } from './UpdateStatus'

// Над списком чатов: вышла новая версия, и от человека что-то нужно. Пока она скачивается, полосы нет.
// «Позже» прячет её на день, «Пропустить» — до следующей версии
export function UpdateNotice() {
  const update = useUpdate()
  const { info, hidden, busy, postpone, skip } = update
  if (hidden || info.state === 'none' || info.state === 'loading') return null
  return (
    <Notice tone="accent" testID="update-notice">
      <UpdateStatus update={update}>
        <Button variant="soft" testID="update-later" onPress={postpone}>
          {t('Позже')}
        </Button>
        <Button variant="soft" testID="update-skip" disabled={busy} onPress={skip}>
          {t('Пропустить')}
        </Button>
      </UpdateStatus>
    </Notice>
  )
}
