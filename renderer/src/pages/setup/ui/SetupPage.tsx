import { CreateIdentityChoice } from '@/features/create-identity'
import { FirstPasscode } from '@/features/manage-passcode'
import { Peek, Scene } from '@/features/new-year'
import { PairDeviceChoice, PairingForm } from '@/features/pair-device'
import { type SetupState } from '@/entities/identity'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Card, ErrorText, Middle, Wallpaper } from '@/shared/ui'
import s from './SetupPage.module.css'

interface Props {
  state: SetupState
  onState: (state: SetupState) => void
}

// Первый запуск: личности на устройстве ещё нет. Человек либо создаёт новую,
// либо подключает это устройство к личности, которая у него уже есть на другом
export function SetupPage({ state, onState }: Props) {
  // Действие на этом экране одно на всех: пока идёт одно, остальные кнопки выключены, отказ показан внизу карточки
  const { busy, error, run } = useAction()

  return (
    <Wallpaper page data-testid="setup" data-stage={state.stage}>
      <Scene tall lights={false}>
        <Middle above={<Peek />}>
          <Card variant="elevated" className={s.card}>
            <h1>Kot</h1>

            {state.stage === 'passcode' && <FirstPasscode onState={onState} />}

            {state.stage === 'choose' && (
              <>
                <p>{t('На этом устройстве ещё нет личности. Личность — это ваш адрес и ключ, которым подписаны ваши сообщения.')}</p>
                <CreateIdentityChoice busy={busy} run={run} onState={onState} />
                <PairDeviceChoice busy={busy} run={run} onState={onState} />
              </>
            )}

            {state.stage === 'pairing' && <PairingForm request={state.request ?? ''} busy={busy} run={run} onState={onState} />}

            {error !== null && <ErrorText data-testid="setup-error">{error}</ErrorText>}
          </Card>
        </Middle>
      </Scene>
    </Wallpaper>
  )
}
