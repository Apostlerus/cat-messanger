import { useState, type FormEvent } from 'react'
import { addressesOf, createGroup, GROUP_LIMIT, GroupCandidates, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'

interface Props {
  chats: ChatInfo[]
  onClose: () => void
  // Группа создана: её можно открыть
  onCreated: (id: string) => void
}

// Новая группа. Создатель в ней сразу, остальные получают приглашение и решают сами
export function CreateGroupDialog({ chats, onClose, onCreated }: Props) {
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      () => createGroup(title, addressesOf(chats, picked)),
      ({ id }) => onCreated(id)
    )
  }

  return (
    <Dialog title="Новая группа" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Название" htmlFor="new-group-title">
          <Input
            block
            autoFocus
            id="new-group-title"
            data-testid="new-group-title"
            value={title}
            maxLength={64}
            placeholder="Например, Дача"
            onChange={(evt) => setTitle(evt.target.value)}
          />
        </Field>
        <Field label="Кого позвать">
          <GroupCandidates chats={chats} present={[]} room={GROUP_LIMIT - 1} picked={picked} onChange={setPicked} />
        </Field>
        <Text tone="muted">
          До {GROUP_LIMIT} человек вместе с вами. Каждый получит приглашение и решит сам. Участники видят адреса друг друга,
          а звать, исключать и переименовывать группу можете только вы. Позвать людей можно и потом.
        </Text>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button type="submit" data-testid="new-group-submit" disabled={busy || title.trim() === ''}>
            Создать группу
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
