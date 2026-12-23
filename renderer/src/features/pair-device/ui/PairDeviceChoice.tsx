import { startPairing, type SetupState } from '@/entities/identity'
import { t } from '@/shared/lang'
import { type RunAction } from '@/shared/lib'
import { Choice } from '@/shared/ui'

interface Props {
  // Идёт ли сейчас другое действие первого запуска
  busy: boolean
  run: RunAction
  onState: (state: SetupState) => void
}

// Второй вариант первого запуска: подключить это устройство к личности, которая уже есть на другом
export function PairDeviceChoice({ busy, run, onState }: Props) {
  return (
    <Choice
      variant="soft"
      data-testid="setup-pair"
      disabled={busy}
      hint={t('Если приложение уже работает у вас на другом устройстве. Адрес, чаты и переписка будут те же. То устройство понадобится один раз, сейчас.')}
      onClick={() => run(startPairing, onState)}
    >
      {t('Это моё второе устройство')}
    </Choice>
  )
}
