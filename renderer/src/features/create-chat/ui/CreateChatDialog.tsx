import { useState, type FormEvent } from 'react'
import { createChat, renameContact } from '@/entities/chat'
import { CopyButton } from '@/shared/clipboard'
import { useAction } from '@/shared/lib'
import { ScanQrButton, ShowQrButton } from '@/shared/qr'
import { Button, Code, Dialog, DialogActions, ErrorText, Field, Input, Text, TextArea } from '@/shared/ui'
import s from './CreateChatDialog.module.css'

interface Props {
  onClose: () => void
  // Чат создан (или уже был): его можно открыть
  onCreated: (id: string) => void
}

// Создатель чата вводит адрес собеседника и получает приглашение для него
export function CreateChatDialog({ onClose, onCreated }: Props) {
  const [address, setAddress] = useState('')
  const [name, setName] = useState('')
  const [invite, setInvite] = useState<string | null>(null)
  const [existing, setExisting] = useState(false)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      async () => {
        const created = await createChat(address)
        // Подпись необязательна. У чата, который уже был, прежнюю подпись пустым полем не снимаем
        if (name.trim() !== '') await renameContact(address, name)
        return created
      },
      (created) => {
        setInvite(created.invite)
        setExisting(created.existing)
        onCreated(created.id)
      }
    )
  }

  return (
    <Dialog title="Новый чат" onClose={onClose}>
      {invite === null ? (
        <form onSubmit={submit}>
          <Field label="Адрес собеседника" htmlFor="new-chat-address">
            <TextArea
              id="new-chat-address"
              data-testid="new-chat-address"
              rows={2}
              autoFocus
              spellCheck={false}
              value={address}
              placeholder="52 знака: собеседник видит свой адрес у себя в меню"
              onChange={(evt) => setAddress(evt.target.value)}
            />
          </Field>
          <div className={s.scan}>
            <ScanQrButton testId="new-chat-scan" onRead={setAddress} />
          </div>
          <Field label="Как его подписать" htmlFor="new-chat-name">
            <Input
              block
              id="new-chat-name"
              data-testid="new-chat-name"
              value={name}
              maxLength={64}
              placeholder="Необязательно. Подпись видите только вы"
              onChange={(evt) => setName(evt.target.value)}
            />
          </Field>
          {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
          <DialogActions>
            <Button type="submit" data-testid="new-chat-submit" disabled={busy || address.trim() === ''}>
              Создать чат
            </Button>
          </DialogActions>
        </form>
      ) : (
        <div>
          <p>{existing ? 'Чат с этим человеком уже есть. Его приглашение:' : 'Чат создан. Передайте собеседнику приглашение:'}</p>
          <Code data-testid="invite-text">{invite}</Code>
          <Text tone="muted">
            Собеседник вставит его у себя в «Войти по приглашению». Приглашение — секрет чата: кто его видел, может
            читать переписку. Писать в чат сможет только владелец адреса, который вы указали.
          </Text>
          <DialogActions>
            <CopyButton text={invite} label="Скопировать приглашение" />
            <ShowQrButton text={invite} title="Приглашение в чат" hint={'На другом компьютере: «Войти по приглашению» → «Сканировать QR». Приглашение — секрет чата: показывайте код только тому, кого приглашаете.'} testId="invite-qr" />
            <Button onClick={onClose}>Готово</Button>
          </DialogActions>
        </div>
      )}
    </Dialog>
  )
}
