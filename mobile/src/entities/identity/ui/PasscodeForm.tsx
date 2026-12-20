import { useState } from 'react'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Field, Input, Row } from '~/shared/ui'

const HINT = 'Не меньше 4 знаков: цифры, буквы, что угодно. Чем длиннее, тем надёжнее: четыре цифры можно перебрать меньше чем за сутки.'

interface Props<Result> {
  // Спросить нынешний код и (или) новый: он набирается дважды
  askNow?: boolean
  askNew?: boolean
  submit: string
  danger?: boolean
  // Пояснение под нынешним кодом
  hint?: string
  action: (now: string, next: string) => Promise<Result>
  onDone: (result: Result) => void
  onCancel?: () => void
}

// Форма для действий с кодом: задать, сменить, убрать, открыть им пароли
export function PasscodeForm<Result>({ askNow = false, askNew = false, submit, danger = false, hint, action, onDone, onCancel }: Props<Result>) {
  const [now, setNow] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const { busy, error, run } = useAction()
  const filled = (!askNow || now !== '') && (!askNew || (next !== '' && again !== ''))
  const code = { secureTextEntry: true, maxLength: 128, autoCapitalize: 'none', autoCorrect: false } as const
  const send = () =>
    run(async () => {
      if (askNew && next !== again) throw new Error('Коды не совпали. Наберите новый код ещё раз')
      return action(now, next)
    }, onDone)
  // Ввод на клавиатуре в последнем поле — то же, что кнопка
  const enter = { submitBehavior: 'submit', onSubmitEditing: () => void (!busy && filled && send()) } as const
  return (
    <>
      {askNow && (
        <Field label="Нынешний код" hint={hint}>
          <Input {...code} {...(askNew ? {} : enter)} autoFocus testID="passcode-current" accessibilityLabel="Нынешний код" value={now} onChangeText={setNow} />
        </Field>
      )}
      {askNew && (
        <>
          <Field label="Новый код">
            <Input {...code} testID="passcode-new" accessibilityLabel="Новый код" value={next} onChangeText={setNext} />
          </Field>
          <Field label="Ещё раз" hint={HINT}>
            <Input {...code} {...enter} testID="passcode-repeat" accessibilityLabel="Новый код ещё раз" value={again} onChangeText={setAgain} />
          </Field>
        </>
      )}
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="passcode-submit" variant={danger ? 'danger' : 'primary'} disabled={busy || !filled} onPress={send}>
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
