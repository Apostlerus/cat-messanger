import { useState } from 'react'
import { changePasscode, PASSCODE_HINT, PasscodeFields, removePasscode, setAutoLock, setPasscode, type LockSettings } from '@/entities/identity'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Field, Row, Select, Text } from '@/shared/ui'
import { formatAutoLock } from '../lib/spans'
import s from './PasscodePanel.module.css'

interface Props {
  settings: LockSettings
  onSettings: (settings: LockSettings) => void
}

// Код-пароль: что он даёт, включить или сменить, срок автоблокировки. Раздел окна настроек
export function PasscodePanel({ settings, onSettings }: Props) {
  // Какая форма открыта поверх настроек
  const [form, setForm] = useState<'change' | 'remove' | null>(null)
  const { busy, error, run } = useAction()

  const done = (next: LockSettings) => {
    setForm(null)
    onSettings(next)
  }
  const back = () => setForm(null)

  return (
    <div data-testid="passcode-panel">
      {!settings.enabled && (
        <>
          <p className={s.about}>
            {t('Приложение будет спрашивать код при запуске и после блокировки. Чаты и ключи, которые лежат на этом компьютере, без кода не прочесть даже под вашей учётной записью.')}
          </p>
          <p className={s.about}>
            <b>{t('Забытый код восстановить нельзя.')}</b>{t(' Останется только стереть данные с этого устройства.')}
          </p>
          <PasscodeFields
            askCurrent={false}
            askNew
            submit={t('Включить')}
            hint={PASSCODE_HINT}
            action={(_current, passcode) => setPasscode(passcode)}
            onDone={done}
          />
        </>
      )}

      {settings.enabled && form === null && (
        <>
          <Text data-testid="passcode-on">{t('Код-пароль включён. Заблокировать приложение можно замком рядом с поиском или клавишами Ctrl+L.')}</Text>
          <Field
            label={t('Блокировать, если за компьютером никого нет')}
            htmlFor="auto-lock"
            hint={t('Сообщения приходят и в заблокированное приложение, звонок тоже слышно. Кто пишет и звонит, видно только после ввода кода.')}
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
              {t('Сменить код')}
            </Button>
            {!settings.required && (
              <Button variant="dangerOutline" data-testid="passcode-remove" onClick={() => setForm('remove')}>
                {t('Выключить')}
              </Button>
            )}
          </Row>
          {settings.required && (
            <p className={s.required} data-testid="passcode-required">
              {t('Выключить код нельзя: в этой системе нет связки ключей (GNOME или KDE), и ключ вашей личности заперт только им.')}
            </p>
          )}
        </>
      )}

      {settings.enabled && form === 'change' && (
        <PasscodeFields key="change" askCurrent askNew submit={t('Сменить')} hint={PASSCODE_HINT} action={changePasscode} onDone={done} onCancel={back} />
      )}
      {settings.enabled && form === 'remove' && (
        <>
          <p className={s.about}>{t('Приложение перестанет спрашивать код. Данные останутся зашифрованы ключом вашей учётной записи на этом компьютере.')}</p>
          <PasscodeFields key="remove" askCurrent askNew={false} danger submit={t('Выключить')} action={removePasscode} onDone={done} onCancel={back} />
        </>
      )}
    </div>
  )
}
