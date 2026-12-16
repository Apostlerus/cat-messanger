import { useState } from 'react'
import { removeMessage, type FeedEntry, type RemoveScope } from '@/entities/message'
import { Choice, Dialog, Text } from '@/shared/ui'
import s from './RemoveDialog.module.css'

interface Props {
  chatId: string
  entry: FeedEntry
  // Группа: «у участников», а не «у собеседника»
  group: boolean
  // В чат можно писать: без этого своё сообщение можно убрать только у себя
  canWrite: boolean
  onClose: () => void
  onError: (message: string) => void
}

// У кого убрать сообщение. Своё — у себя, у остальных или у всех; чужое — только у себя
export function RemoveDialog({ chatId, entry, group, canWrite, onClose, onError }: Props) {
  const [busy, setBusy] = useState(false)
  const own = entry.mine && canWrite
  const others = group ? 'участников группы' : 'собеседника'

  const remove = async (scope: RemoveScope) => {
    setBusy(true)
    try {
      await removeMessage(chatId, entry.pos, scope)
      onClose()
    } catch (err) {
      onError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <Dialog title="Удалить сообщение" onClose={onClose}>
      <div className={s.choices} data-testid="remove-dialog">
        {own && (
          <Choice variant="danger" disabled={busy} data-testid="remove-all" hint={'Пропадёт и у вас, и у ' + others + '.'} onClick={() => remove('all')}>
            Удалить у всех
          </Choice>
        )}
        {own && entry.removed === null && (
          <Choice
            variant="soft"
            disabled={busy}
            data-testid="remove-others"
            hint={'Пропадёт у ' + others + ', а у вас останется с пометкой.'}
            onClick={() => remove('others')}
          >
            {group ? 'Удалить у участников' : 'Удалить у собеседника'}
          </Choice>
        )}
        <Choice
          variant="soft"
          disabled={busy}
          data-testid="remove-me"
          hint={entry.mine ? 'Только на этом устройстве. У ' + others + ' сообщение останется.' : 'Только на этом устройстве. У остальных сообщение останется.'}
          onClick={() => remove('me')}
        >
          Удалить у себя
        </Choice>
        {own && (
          <Text tone="muted" size="s">
            У кого Kot версии ниже 0.12, у того сообщение останется, а ниже появится строчка «Удалено сообщение».
          </Text>
        )}
      </div>
    </Dialog>
  )
}
