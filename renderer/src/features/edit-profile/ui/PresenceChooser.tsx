import { updateProfile } from '@/entities/viewer'
import { type PresenceState } from '@/shared/api'
import { useAction } from '@/shared/lib'
import { CheckIcon, ErrorText, MenuItem, PresenceDot, SwitchItem, Text } from '@/shared/ui'

// Названия без рода: «Отошёл» и «Занят» пришлось бы угадывать, он это или она
const STATES: { id: PresenceState; title: string }[] = [
  { id: 'online', title: 'В сети' },
  { id: 'away', title: 'Нет на месте' },
  { id: 'busy', title: 'Много дел' },
  { id: 'dnd', title: 'Не беспокоить' }
]

// Своё состояние: точка у кружка, пока вы на связи. Меняется сразу и на всех своих устройствах
export function PresenceChooser({ state }: { state: PresenceState }) {
  const { error, run } = useAction()
  return (
    <>
      <div role="radiogroup" aria-label="Состояние" data-testid="presence-options">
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
        Состояние видят собеседники, пока вы в сети. «Не беспокоить» к тому же выключает у вас звук сообщений; звонки звонят как обычно.
      </Text>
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
        label="Показывать время, когда вы были в сети"
        hint="Если выключить, собеседники увидят только «недавно» или «на этой неделе». Точное время других вы тогда тоже не увидите."
        checked={showSeen}
        disabled={busy}
        data-testid="seen-switch"
        onChange={(checked) => run(() => updateProfile({ showSeen: checked }))}
      />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
    </>
  )
}
