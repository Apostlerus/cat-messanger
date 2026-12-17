import { useState, type FormEvent } from 'react'
import { joinChat } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { ScanQrButton } from '@/shared/qr'
import { Button, Dialog, DialogActions, ErrorText, Field, TextArea } from '@/shared/ui'
import s from './JoinChatDialog.module.css'

interface Props {
  onClose: () => void
  // Устройство вошло в чат (или уже было в нём): его можно открыть
  onJoined: (id: string) => void
}

// Приглашённый вставляет строку, полученную от создателя чата
export function JoinChatDialog({ onClose, onJoined }: Props) {
  const [invite, setInvite] = useState('')
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      () => joinChat(invite),
      (joined) => onJoined(joined.id)
    )
  }

  return (
    <Dialog title="Войти по приглашению" onClose={onClose}>
      <form onSubmit={submit}>
        <Field
          label="Приглашение"
          htmlFor="join-invite"
          hint="Войти получится, когда создатель чата окажется в сети одновременно с вами."
        >
          <TextArea
            id="join-invite"
            data-testid="join-invite"
            rows={3}
            autoFocus
            spellCheck={false}
            value={invite}
            placeholder="104 знака: строку выдаёт создатель чата"
            onChange={(evt) => setInvite(evt.target.value)}
          />
        </Field>
        <div className={s.scan}>
          <ScanQrButton testId="join-scan" onRead={setInvite} />
        </div>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button type="submit" data-testid="join-submit" disabled={busy || invite.trim() === ''}>
            Войти
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
