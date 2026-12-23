import { useState } from 'react'
import { type Card } from '@/entities/message'
import { t } from '@/shared/lang'
import { BellIcon, ChecklistIcon, ContextMenu, IconButton, KeyIcon, MenuItem, PlusIcon } from '@/shared/ui'

interface Props {
  disabled: boolean
  onPick: (kind: Card['kind']) => void
}

// Плюс в строке ввода чата «Сохранённые»: завести список дел, напоминание или пароль. Просто заметка — это обычное
// сообщение, для неё есть поле ввода
export function NewCardButton({ disabled, onPick }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const pick = (kind: Card['kind']) => () => {
    setMenu(null)
    onPick(kind)
  }
  return (
    <>
      <IconButton
        label={t('Список дел, напоминание, пароль')}
        tone={menu === null ? 'neutral' : 'accent'}
        data-testid="card-new"
        disabled={disabled}
        onClick={(evt) => {
          const box = evt.currentTarget.getBoundingClientRect()
          setMenu({ x: box.left, y: box.top })
        }}
      >
        <PlusIcon />
      </IconButton>
      {menu !== null && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} data-testid="card-menu">
          <MenuItem icon={<ChecklistIcon />} label={t('Список дел')} data-testid="card-new-todo" onClick={pick('todo')} />
          <MenuItem icon={<BellIcon />} label={t('Напоминание')} data-testid="card-new-remind" onClick={pick('remind')} />
          <MenuItem icon={<KeyIcon />} label={t('Пароль')} data-testid="card-new-secret" onClick={pick('secret')} />
        </ContextMenu>
      )}
    </>
  )
}
