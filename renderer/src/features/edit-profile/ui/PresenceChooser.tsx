import { updateProfile } from '@/entities/viewer'
import { type PresenceState } from '@/shared/api'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CheckIcon, ErrorText, MenuItem, PresenceDot, SwitchItem, Text } from '@/shared/ui'
import { STATES } from '../config/states'

// Своё состояние: точка у кружка, пока вы на связи. Меняется сразу и на всех своих устройствах
export function PresenceChooser({ state }: { state: PresenceState }) {
  const { error, run } = useAction()
  return (
    <>
      <div role="radiogroup" aria-label={t('Состояние')} data-testid="presence-options">
        {STATES.map((item) => (
          <MenuItem
            key={item.id}
            role="radio"
            aria-checked={item.id === state}
            icon={<PresenceDot state={item.id} />}
            label={item.title}
            trailing={item.id === state && <CheckIcon size={18} />}
            data-testid="presence-option"
            data-state={item.id}
            onClick={() => item.id !== state && run(() => updateProfile({ state: item.id }))}
          />
        ))}
      </div>
      <Text tone="muted" size="s">
        {t('Состояние видят собеседники, пока вы в сети. «Не беспокоить» к тому же выключает у вас звук сообщений; звонки звонят как обычно.')}
      </Text>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </>
  )
}

// Сообщать ли собеседникам, что их сообщения прочитаны. Кто не сообщает, тот и сам этого не видит
export function ReadsSwitch({ showReads }: { showReads: boolean }) {
  const { busy, error, run } = useAction()
  return (
    <>
      <SwitchItem
        label={t('Сообщать, что вы прочитали сообщение')}
        hint={t('Если выключить, собеседники не узнают, прочитали ли вы их сообщения. Кто прочитал ваши, вы тогда тоже не увидите.')}
        checked={showReads}
        disabled={busy}
        data-testid="reads-switch"
        onChange={(checked) => run(() => updateProfile({ showReads: checked }))}
      />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </>
  )
}

// Показывать ли собеседникам, когда вы были в сети. Кто не показывает своё время, тот не видит и чужого
export function SeenSwitch({ showSeen }: { showSeen: boolean }) {
  const { busy, error, run } = useAction()
  return (
    <>
      <SwitchItem
        label={t('Показывать время, когда вы были в сети')}
        hint={t('Если выключить, собеседники увидят только «недавно» или «на этой неделе». Точное время других вы тогда тоже не увидите.')}
        checked={showSeen}
        disabled={busy}
        data-testid="seen-switch"
        onChange={(checked) => run(() => updateProfile({ showSeen: checked }))}
      />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </>
  )
}
