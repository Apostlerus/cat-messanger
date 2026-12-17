import { useState, type FormEvent } from 'react'
import { type LockSettings } from '@/entities/identity'
import { useAction } from '@/shared/lib'
import { Button, DialogActions, ErrorText, Field, Input } from '@/shared/ui'

interface Props {
  // Спрашивать ли нынешний код и новый (новый — дважды)
  askCurrent: boolean
  askNew: boolean
  submit: string
  danger?: boolean
  hint?: string
  action: (current: string, passcode: string) => Promise<LockSettings>
  onDone: (settings: LockSettings) => void
  // Вернуться назад; нет — и кнопки «Отмена» нет
  onCancel?: () => void
}

// Форма для всех трёх действий с кодом: задать, сменить, убрать
export function PasscodeFields({ askCurrent, askNew, submit, danger = false, hint, action, onDone, onCancel }: Props) {
  const [current, setCurrent] = useState('')
  const [passcode, setPasscode] = useState('')
  const [repeat, setRepeat] = useState('')
  const { busy, error, run } = useAction()
  const filled = (!askCurrent || current !== '') && (!askNew || (passcode !== '' && repeat !== ''))

  const onSubmit = (evt: FormEvent) => {
    evt.preventDefault()
    run(async () => {
      if (askNew && passcode !== repeat) throw new Error('Коды не совпали. Наберите новый код ещё раз')
      return action(current, passcode)
    }, onDone)
  }

  const input = (id: string, value: string, set: (value: string) => void, first: boolean) => (
    <Input
      block
      id={id}
      data-testid={id}
      type="password"
      value={value}
      autoFocus={first}
      autoComplete="off"
      maxLength={128}
      onChange={(evt) => set(evt.target.value)}
    />
  )

  return (
    <form onSubmit={onSubmit}>
      {askCurrent && (
        <Field label="Нынешний код" htmlFor="passcode-current">
          {input('passcode-current', current, setCurrent, true)}
        </Field>
      )}
      {askNew && (
        <>
          <Field label="Новый код" htmlFor="passcode-new">
            {input('passcode-new', passcode, setPasscode, !askCurrent)}
          </Field>
          <Field label="Ещё раз" htmlFor="passcode-repeat" hint={hint}>
            {input('passcode-repeat', repeat, setRepeat, false)}
          </Field>
        </>
      )}
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {onCancel !== undefined && (
          <Button variant="soft" disabled={busy} onClick={onCancel}>
            Отмена
          </Button>
        )}
        <Button type="submit" variant={danger ? 'danger' : 'primary'} data-testid="passcode-submit" disabled={busy || !filled}>
          {submit}
        </Button>
      </DialogActions>
    </form>
  )
}
