import { createIdentity, type SetupState } from '@/entities/identity'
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
    <Choice data-testid="setup-create" disabled={busy} hint="Если вы здесь впервые." onClick={() => run(createIdentity, onState)}>
      Создать новую личность
    </Choice>
  )
}
