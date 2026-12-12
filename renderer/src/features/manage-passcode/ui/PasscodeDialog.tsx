import { useState } from 'react'
import { changePasscode, removePasscode, setAutoLock, setPasscode, type LockSettings } from '@/entities/identity'
import { useAction } from '@/shared/lib'
import { Button, Dialog, ErrorText, Field, Row, Select, Text } from '@/shared/ui'
import { formatAutoLock } from '../lib/spans'
import { PasscodeFields } from './PasscodeFields'
import s from './PasscodeDialog.module.css'

interface Props {
  settings: LockSettings
  onSettings: (settings: LockSettings) => void
  onClose: () => void
}

const STRENGTH = 'Не меньше 4 знаков: цифры, буквы, что угодно. Чем длиннее, тем надёжнее: четыре цифры можно перебрать меньше чем за сутки.'

// Код-пароль: что он даёт, включить или сменить, срок автоблокировки
export function PasscodeDialog({ settings, onSettings, onClose }: Props) {
  // Какая форма открыта поверх настроек
  const [form, setForm] = useState<'change' | 'remove' | null>(null)
  const { busy, error, run } = useAction()

  const done = (next: LockSettings) => {
    setForm(null)
    onSettings(next)
  }
  const back = () => setForm(null)

  return (
    <Dialog title="Код-пароль" onClose={onClose}>
      {!settings.enabled && (
        <>
          <p className={s.about}>
            Приложение будет спрашивать код при запуске и после блокировки. Чаты и ключи, которые лежат на этом
            компьютере, без кода не прочесть даже под вашей учётной записью.
          </p>
          <p className={s.about}>
            <b>Забытый код восстановить нельзя.</b> Останется только стереть данные с этого устройства.
          </p>
          <PasscodeFields
            askCurrent={false}
            askNew
            submit="Включить"
            hint={STRENGTH}
            action={(_current, passcode) => setPasscode(passcode)}
            onDone={done}
            onCancel={onClose}
          />
        </>
      )}

      {settings.enabled && form === null && (
        <>
          <Text data-testid="passcode-on">Код-пароль включён. Заблокировать приложение можно замком рядом с поиском или клавишами Ctrl+L.</Text>
          <Field
            label="Блокировать, если за компьютером никого нет"
            htmlFor="auto-lock"
            hint="Сообщения приходят и в заблокированное приложение, звонок тоже слышно. Кто пишет и звонит, видно только после ввода кода."
          >
            <Select
              block
              id="auto-lock"
              data-testid="auto-lock"
              value={settings.autoLock}
              disabled={busy}
              onChange={(evt) => {
                const value = Number(evt.target.value)
                run(() => setAutoLock(value), onSettings)
              }}
            >
              {settings.choices.map((value) => (
                <option key={value} value={value}>
                  {formatAutoLock(value)}
                </option>
              ))}
            </Select>
          </Field>
          {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
          <Row className={s.actions}>
            <Button variant="soft" data-testid="passcode-change" onClick={() => setForm('change')}>
              Сменить код
            </Button>
            <Button variant="dangerOutline" data-testid="passcode-remove" onClick={() => setForm('remove')}>
              Выключить
            </Button>
          </Row>
        </>
      )}

      {settings.enabled && form === 'change' && (
        <PasscodeFields key="change" askCurrent askNew submit="Сменить" hint={STRENGTH} action={changePasscode} onDone={done} onCancel={back} />
      )}
      {settings.enabled && form === 'remove' && (
        <>
          <p className={s.about}>Приложение перестанет спрашивать код. Данные останутся зашифрованы ключом вашей учётной записи Windows.</p>
          <PasscodeFields key="remove" askCurrent askNew={false} danger submit="Выключить" action={removePasscode} onDone={done} onCancel={back} />
        </>
      )}
    </Dialog>
  )
}
