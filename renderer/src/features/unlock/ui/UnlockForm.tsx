import { useEffect, useRef, useState, type FormEvent } from 'react'
import { unlock, type SetupState } from '@/entities/identity'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Input } from '@/shared/ui'
import s from './UnlockForm.module.css'

// Ввод кода. Неверный код стирается из поля: его всё равно набирают заново
export function UnlockForm({ onState }: { onState: (state: SetupState) => void }) {
  const [passcode, setPasscode] = useState('')
  const { busy, error, run } = useAction()
  const field = useRef<HTMLInputElement>(null)

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => unlock(passcode), onState)
  }

  useEffect(() => {
    if (error === null) return
    setPasscode('')
    field.current?.focus()
  }, [error])

  return (
    <form className={s.form} onSubmit={submit}>
      <Input
        block
        ref={field}
        type="password"
        aria-label="Код-пароль"
        placeholder="Код-пароль"
        data-testid="unlock-input"
        value={passcode}
        autoFocus
        autoComplete="off"
        maxLength={128}
        onChange={(evt) => setPasscode(evt.target.value)}
      />
      <Button type="submit" size="l" block data-testid="unlock-submit" disabled={busy || passcode === ''}>
        {busy ? 'Проверяем…' : 'Разблокировать'}
      </Button>
      {error !== null && <ErrorText data-testid="unlock-error">{error}</ErrorText>}
    </form>
  )
}
