import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isWhole, PASSCODE_HINT, PasscodeFields, setPasscode } from '@/entities/identity'
import { openSecrets } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'
import { type SecretGate } from '../model/useSecretGate'

// Код-пароль, который открывает сохранённые пароли. Если он ещё не задан, его придумывают здесь же:
// без него пароли увидел бы любой, кто сел за компьютер
export function SecretGateDialog({ gate }: { gate: SecretGate }) {
  if (gate.asking === null) return null
  const close = () => gate.answer(false)
  const done = () => gate.answer(true)
  if (gate.asking.enabled) return <EnterPasscode length={gate.asking.length} onClose={close} onDone={done} />
  return (
    <Dialog title={t('Сначала код-пароль')} onClose={close}>
      <Text data-testid="secret-no-passcode">
        {t('Сохранённые пароли открывает код-пароль Kot, а он ещё не задан. Придумайте его: Kot будет спрашивать его и при запуске.')}
      </Text>
      <Text>
        <b>{t('Забытый код восстановить нельзя.')}</b>{t(' Останется только стереть данные с этого устройства.')}
      </Text>
      <PasscodeFields
        askCurrent={false}
        askNew
        submit={t('Задать код-пароль')}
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

// Как на экране блокировки: код набран целиком — проверяется сам, неверный стирается
function EnterPasscode({ length, onClose, onDone }: { length: number | null; onClose: () => void; onDone: () => void }) {
  const [passcode, setValue] = useState('')
  const { busy, error, run } = useAction()
  const field = useRef<HTMLInputElement>(null)
  const check = (code: string) => {
    if (!busy) void run(() => openSecrets(code), onDone)
  }
  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    check(passcode)
  }
  useEffect(() => {
    if (error === null) return
    setValue('')
    field.current?.focus()
  }, [error])
  return (
    <Dialog title={t('Код-пароль')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('Код-пароль Kot')} htmlFor="secret-passcode" hint={t('Пароли будут открыты 5 минут, потом спрошу снова.')}>
          <Input
            block
            autoFocus
            ref={field}
            id="secret-passcode"
            data-testid="secret-passcode"
            type="password"
            value={passcode}
            autoComplete="off"
            maxLength={128}
            onChange={(evt) => {
              setValue(evt.target.value)
              if (isWhole(evt.target.value, length)) check(evt.target.value)
            }}
          />
        </Field>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button variant="soft" onClick={onClose}>
            {t('Отмена')}
          </Button>
          <Button type="submit" data-testid="secret-open" disabled={busy || passcode === ''}>
            {t('Открыть')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
