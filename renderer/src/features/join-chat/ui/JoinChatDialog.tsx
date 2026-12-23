import { useState, type FormEvent } from 'react'
import { joinChat } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ScanQrButton } from '@/shared/qr'
import { Button, Dialog, DialogActions, ErrorText, Field, Text, TextArea } from '@/shared/ui'
import s from './JoinChatDialog.module.css'

interface Props {
  onClose: () => void
  // Устройство вошло в чат (или уже было в нём): его можно открыть
  onJoined: (id: string) => void
}

// Приглашённый вставляет строку, полученную от создателя чата, или приглашение в Kot — одно на всех. По второму
// чат сразу не начинается: сначала тот, кто приглашал, должен согласиться
export function JoinChatDialog({ onClose, onJoined }: Props) {
  const [invite, setInvite] = useState('')
  const [asked, setAsked] = useState(false)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      () => joinChat(invite),
      (joined) => (joined.id === null ? setAsked(true) : onJoined(joined.id))
    )
  }

  if (asked) {
    return (
      <Dialog title={t('Просьба отправлена')} onClose={onClose}>
        <Text as="p" data-testid="join-asked">
          {t('Это приглашение в Kot. Тот, кто его прислал, увидит вашу просьбу, когда вы оба будете в сети. Примет её — и чат сам появится в списке.')}
        </Text>
        <DialogActions>
          <Button data-testid="join-asked-done" onClick={onClose}>
            {t('Понятно')}
          </Button>
        </DialogActions>
      </Dialog>
    )
  }

  return (
    <Dialog title={t('Войти по приглашению')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field
          label={t('Приглашение')}
          htmlFor="join-invite"
          hint={t('Войти получится, когда тот, кто вас зовёт, окажется в сети одновременно с вами.')}
        >
          <TextArea
            id="join-invite"
            data-testid="join-invite"
            rows={3}
            autoFocus
            spellCheck={false}
            value={invite}
            placeholder={t('Приглашение или всё сообщение, в котором оно пришло')}
            onChange={(evt) => setInvite(evt.target.value)}
          />
        </Field>
        <div className={s.scan}>
          <ScanQrButton testId="join-scan" onRead={setInvite} />
        </div>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button type="submit" data-testid="join-submit" disabled={busy || invite.trim() === ''}>
            {t('Войти')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
