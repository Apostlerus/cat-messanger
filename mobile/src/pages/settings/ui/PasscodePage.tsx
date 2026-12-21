import { useEffect, useState } from 'react'
import { formatAutoLock } from '@/features/manage-passcode'
import { changePasscode, fetchLock, removePasscode, setAutoLock, setPasscode, type LockSettings } from '@/entities/identity'
import { useAction } from '@/shared/lib'
import { PasscodeForm } from '~/entities/identity'
import { hideRecents } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { Button, ErrorText, Heading, OptionRow, Page, Row, Text } from '~/shared/ui'

export function PasscodePage({ navigation }: ScreenProps<'Passcode'>) {
  const [settings, setSettings] = useState<LockSettings | null>(null)
  const [form, setForm] = useState<'change' | 'remove' | null>(null)
  const { error, run } = useAction()
  useEffect(() => void fetchLock().then(setSettings, () => {}), [])
  const done = (next: LockSettings) => {
    setForm(null)
    setSettings(next)
    void hideRecents(next.enabled).catch(() => {})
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
          <PasscodeForm key="set" askNew submit="Включить" action={(_now, next) => setPasscode(next)} onDone={done} />
        </>
      ) : form !== null ? (
        <>
          {form === 'remove' && <Text>Kot перестанет спрашивать код. Данные останутся зашифрованы ключом из хранилища телефона.</Text>}
          <PasscodeForm key={form} askNow askNew={form === 'change'} danger={form === 'remove'} submit={form === 'change' ? 'Сменить' : 'Выключить'} action={form === 'change' ? changePasscode : removePasscode} onDone={done} onCancel={() => setForm(null)} />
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
