import { useState, type FormEvent } from 'react'
import { addressesOf, createGroup, GROUP_LIMIT, GroupCandidates, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'
import { CREATE_HINT, TITLE_EXAMPLE } from '../config/texts'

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
    <Dialog title={t('Новая группа')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('Название')} htmlFor="new-group-title">
          <Input
            block
            autoFocus
            id="new-group-title"
            data-testid="new-group-title"
            value={title}
            maxLength={64}
            placeholder={TITLE_EXAMPLE}
            onChange={(evt) => setTitle(evt.target.value)}
          />
        </Field>
        <Field label={t('Кого позвать')}>
          <GroupCandidates chats={chats} present={[]} room={GROUP_LIMIT - 1} picked={picked} onChange={setPicked} />
        </Field>
        <Text tone="muted">{CREATE_HINT}</Text>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button type="submit" data-testid="new-group-submit" disabled={busy || title.trim() === ''}>
            {t('Создать группу')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
