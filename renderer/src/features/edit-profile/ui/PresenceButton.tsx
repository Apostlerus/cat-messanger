import { useState } from 'react'
import { updateProfile } from '@/entities/viewer'
import { type PresenceState } from '@/shared/api'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CheckIcon, ContextMenu, MenuItem, PresenceDot, Text } from '@/shared/ui'
import { STATES } from '../config/states'
import s from './PresenceButton.module.css'

// Своё состояние строкой под именем: щелчок открывает короткое меню из четырёх состояний.
// То же, что в «Настройки» → «Профиль», только быстрее
export function PresenceButton({ state }: { state: PresenceState }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const { error, run } = useAction()
  const current = STATES.find((item) => item.id === state) ?? STATES[0]
  return (
    <>
      <button
        type="button"
        className={s.root}
        title={t('Сменить состояние')}
        data-testid="menu-presence"
        data-state={state}
        onClick={(evt) => {
          const box = evt.currentTarget.getBoundingClientRect()
          setAt({ x: box.left, y: box.bottom + 4 })
        }}
      >
        <PresenceDot state={state} size={10} />
        <span>{current.title}</span>
        <span className={s.more} aria-hidden="true">
          ▾
        </span>
      </button>
      {error !== null && (
        <Text as="div" tone="danger" size="xs">
          {error}
        </Text>
      )}
      {at !== null && (
        <ContextMenu x={at.x} y={at.y} onClose={() => setAt(null)} data-testid="menu-presence-options">
          {STATES.map((item) => (
            <MenuItem
              key={item.id}
              role="menuitemradio"
              aria-checked={item.id === state}
              icon={<PresenceDot state={item.id} />}
              label={item.title}
              trailing={item.id === state && <CheckIcon size={18} />}
              data-testid="menu-presence-option"
              data-state={item.id}
              onClick={() => {
                setAt(null)
                if (item.id !== state) run(() => updateProfile({ state: item.id }))
              }}
            />
          ))}
        </ContextMenu>
      )}
    </>
  )
}
