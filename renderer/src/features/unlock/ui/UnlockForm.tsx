import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isWhole, unlock, type SetupState } from '@/entities/identity'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Input } from '@/shared/ui'
import s from './UnlockForm.module.css'

// Ввод кода. Набран целиком — проверяем сразу, кнопку нажимать не надо. length — сколько в нём знаков, null — неизвестно.
// Неверный код стирается из поля: его всё равно набирают заново
export function UnlockForm({ length, onState }: { length: number | null; onState: (state: SetupState) => void }) {
  const [passcode, setPasscode] = useState('')
  const { busy, error, run } = useAction()
  const field = useRef<HTMLInputElement>(null)

  const check = (code: string) => {
    if (!busy) void run(() => unlock(code), onState)
  }
  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    check(passcode)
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
        aria-label={t('Код-пароль')}
        placeholder={t('Код-пароль')}
        data-testid="unlock-input"
        value={passcode}
        autoFocus
        autoComplete="off"
        maxLength={128}
        onChange={(evt) => {
          setPasscode(evt.target.value)
          if (isWhole(evt.target.value, length)) check(evt.target.value)
        }}
      />
      <Button type="submit" size="l" block data-testid="unlock-submit" disabled={busy || passcode === ''}>
        {busy ? t('Проверяем…') : t('Разблокировать')}
      </Button>
      {error !== null && <ErrorText data-testid="unlock-error">{error}</ErrorText>}
    </form>
  )
}
