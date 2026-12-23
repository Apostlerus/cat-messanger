import { createIdentity, type SetupState } from '@/entities/identity'
import { t } from '@/shared/lang'
import { type RunAction } from '@/shared/lib'
import { Choice } from '@/shared/ui'

interface Props {
  // Идёт ли сейчас другое действие первого запуска
  busy: boolean
  run: RunAction
  onState: (state: SetupState) => void
}

// Первый вариант первого запуска: завести новую личность — новый адрес и ключ
export function CreateIdentityChoice({ busy, run, onState }: Props) {
  return (
    <Choice data-testid="setup-create" disabled={busy} hint={t('Если вы здесь впервые.')} onClick={() => run(createIdentity, onState)}>
      {t('Создать новую личность')}
    </Choice>
  )
}
