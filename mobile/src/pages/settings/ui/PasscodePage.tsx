import { useEffect, useState } from 'react'
import { formatAutoLock } from '@/features/manage-passcode'
import { changePasscode, fetchLock, removePasscode, setAutoLock, setPasscode, type LockSettings } from '@/entities/identity'
import { useAction } from '@/shared/lib'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Field, Heading, Input, OptionRow, Page, Row, Text } from '~/shared/ui'

const HINT = 'Не меньше 4 знаков: цифры, буквы, что угодно. Чем длиннее, тем надёжнее: четыре цифры можно перебрать меньше чем за сутки.'

export function PasscodePage({ navigation }: ScreenProps<'Passcode'>) {
  const [settings, setSettings] = useState<LockSettings | null>(null)
  const [form, setForm] = useState<'change' | 'remove' | null>(null)
  const { error, run } = useAction()
  useEffect(() => void fetchLock().then(setSettings, () => {}), [])
  const done = (next: LockSettings) => {
    setForm(null)
    setSettings(next)
  }

  return (
    <Page title="Код-пароль" onBack={navigation.goBack} testID="passcode">
      {settings === null ? (
        <Text tone="muted">Загружаем…</Text>
      ) : !settings.enabled ? (
        <>
          <Text>Kot будет спрашивать код при запуске и после блокировки. Чаты и ключи, которые лежат на телефоне, без кода не прочесть.</Text>
          <Text style={{ marginTop: 8 }} weight="medium">
            Забытый код восстановить нельзя. Останется только стереть данные с этого устройства.
          </Text>
          <Form key="set" askNew submit="Включить" action={(_now, next) => setPasscode(next)} onDone={done} />
        </>
      ) : form !== null ? (
        <>
          {form === 'remove' && <Text>Kot перестанет спрашивать код. Данные останутся зашифрованы ключом из хранилища телефона.</Text>}
          <Form key={form} askNow askNew={form === 'change'} danger={form === 'remove'} submit={form === 'change' ? 'Сменить' : 'Выключить'} action={form === 'change' ? changePasscode : removePasscode} onDone={done} onCancel={() => setForm(null)} />
        </>
      ) : (
        <>
          <Text testID="passcode-on">Код-пароль включён. Заблокировать Kot сразу можно замком над списком чатов.</Text>
          <Heading>Блокировать, если Kot не на экране</Heading>
          {settings.choices.map((value) => (
            <OptionRow key={value} label={formatAutoLock(value)} selected={value === settings.autoLock} testID={'autolock-' + value} onPress={() => run(() => setAutoLock(value), setSettings)} />
          ))}
          <Text size="s" tone="muted">
            Сообщения приходят и в заблокированный Kot. Кто пишет, видно только после ввода кода.
          </Text>
          {error !== null && <ErrorText>{error}</ErrorText>}
          <Row>
            <Button variant="soft" testID="passcode-change" onPress={() => setForm('change')}>
              Сменить код
            </Button>
            <Button variant="dangerOutline" testID="passcode-remove" onPress={() => setForm('remove')}>
              Выключить
            </Button>
          </Row>
        </>
      )}
    </Page>
  )
}

interface FormProps {
  askNow?: boolean
  askNew: boolean
  submit: string
  danger?: boolean
  action: (now: string, next: string) => Promise<LockSettings>
  onDone: (settings: LockSettings) => void
  onCancel?: () => void
}

// Форма для действий с кодом: задать, сменить, убрать
function Form({ askNow = false, askNew, submit, danger = false, action, onDone, onCancel }: FormProps) {
  const [now, setNow] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const { busy, error, run } = useAction()
  const filled = (!askNow || now !== '') && (!askNew || (next !== '' && again !== ''))
  const code = { secureTextEntry: true, maxLength: 128, autoCapitalize: 'none', autoCorrect: false } as const
  return (
    <>
      {askNow && (
        <Field label="Нынешний код">
          <Input {...code} autoFocus testID="passcode-current" value={now} onChangeText={setNow} />
        </Field>
      )}
      {askNew && (
        <>
          <Field label="Новый код">
            <Input {...code} testID="passcode-new" value={next} onChangeText={setNext} />
          </Field>
          <Field label="Ещё раз" hint={HINT}>
            <Input {...code} testID="passcode-repeat" value={again} onChangeText={setAgain} />
          </Field>
        </>
      )}
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button
          testID="passcode-submit"
          variant={danger ? 'danger' : 'primary'}
          disabled={busy || !filled}
          onPress={() =>
            run(async () => {
              if (askNew && next !== again) throw new Error('Коды не совпали. Наберите новый код ещё раз')
              return action(now, next)
            }, onDone)
          }
        >
          {submit}
        </Button>
        {onCancel !== undefined && (
          <Button variant="soft" disabled={busy} onPress={onCancel}>
            Отмена
          </Button>
        )}
      </Row>
    </>
  )
}
