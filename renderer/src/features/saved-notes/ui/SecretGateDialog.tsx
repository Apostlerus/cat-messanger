import { useState, type FormEvent } from 'react'
import { PASSCODE_HINT, PasscodeFields, setPasscode } from '@/entities/identity'
import { openSecrets } from '@/entities/message'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'
import { type SecretGate } from '../model/useSecretGate'

// Код-пароль, который открывает сохранённые пароли. Если он ещё не задан, его придумывают здесь же:
// без него пароли увидел бы любой, кто сел за компьютер
export function SecretGateDialog({ gate }: { gate: SecretGate }) {
  if (gate.asking === null) return null
  const close = () => gate.answer(false)
  const done = () => gate.answer(true)
  if (gate.asking.enabled) return <EnterPasscode onClose={close} onDone={done} />
  return (
    <Dialog title="Сначала код-пароль" onClose={close}>
      <Text data-testid="secret-no-passcode">
        Сохранённые пароли открывает код-пароль Kot, а он ещё не задан. Придумайте его: Kot будет спрашивать его и при запуске.
      </Text>
      <Text>
        <b>Забытый код восстановить нельзя.</b> Останется только стереть данные с этого устройства.
      </Text>
      <PasscodeFields
        askCurrent={false}
        askNew
        submit="Задать код-пароль"
        hint={PASSCODE_HINT}
        action={async (_current, passcode) => {
          await setPasscode(passcode)
          return openSecrets(passcode)
        }}
        onDone={done}
        onCancel={close}
      />
    </Dialog>
  )
}

function EnterPasscode({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [passcode, setValue] = useState('')
  const { busy, error, run } = useAction()
  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => openSecrets(passcode), onDone)
  }
  return (
    <Dialog title="Код-пароль" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Код-пароль Kot" htmlFor="secret-passcode" hint="Пароли будут открыты 5 минут, потом спрошу снова.">
          <Input
            block
            autoFocus
            id="secret-passcode"
            data-testid="secret-passcode"
            type="password"
            value={passcode}
            autoComplete="off"
            maxLength={128}
            onChange={(evt) => setValue(evt.target.value)}
          />
        </Field>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button variant="soft" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" data-testid="secret-open" disabled={busy || passcode === ''}>
            Открыть
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
