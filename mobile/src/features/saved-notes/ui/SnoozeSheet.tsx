import { SNOOZES } from '@/features/saved-notes'
import { type Snooze } from '@/entities/message'
import { t } from '@/shared/lang'
import { MenuRow, Sheet } from '~/shared/ui'

// На сколько отложить напоминание
export function SnoozeSheet({ onPick, onClose }: { onPick: (until: Snooze) => void; onClose: () => void }) {
  return (
    <Sheet title={t('Отложить')} onClose={onClose} testID="snooze-menu">
      {SNOOZES.map(({ id, label }) => (
        <MenuRow
          key={id}
          icon="Bell"
          label={label}
          testID={'snooze-' + id}
          onPress={() => {
            onClose()
            onPick(id)
          }}
        />
      ))}
    </Sheet>
  )
}
