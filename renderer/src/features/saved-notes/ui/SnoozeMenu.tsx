import { type Snooze } from '@/entities/message'
import { BellIcon, ContextMenu, MenuItem } from '@/shared/ui'
import { SNOOZES } from '../config/texts'

interface Props {
  x: number
  y: number
  onPick: (until: Snooze) => void
  onClose: () => void
}

// На сколько отложить напоминание
export function SnoozeMenu({ x, y, onPick, onClose }: Props) {
  return (
    <ContextMenu x={x} y={y} onClose={onClose} data-testid="snooze-menu">
      {SNOOZES.map(({ id, label }) => (
        <MenuItem
          key={id}
          icon={<BellIcon />}
          label={label}
          data-testid={'snooze-' + id}
          onClick={() => {
            onClose()
            onPick(id)
          }}
        />
      ))}
    </ContextMenu>
  )
}
