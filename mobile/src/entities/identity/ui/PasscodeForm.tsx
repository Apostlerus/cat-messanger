import { useEffect, useState } from 'react'
import { isWhole } from '@/entities/identity'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Field, Input, Row } from '~/shared/ui'

const HINT = t('Не меньше 4 знаков: цифры, буквы, что угодно. Чем длиннее, тем надёжнее: четыре цифры можно перебрать меньше чем за сутки.')

interface Props<Result> {
  // Спросить нынешний код и (или) новый: он набирается дважды
  askNow?: boolean
  askNew?: boolean
  submit: string
  danger?: boolean
  // Пояснение под нынешним кодом
  hint?: string
  // Сколько знаков в нынешнем коде. Дано — код проверяется сам, как только набран целиком, а неверный стирается.
  // Для действий, которые не отменить (убрать код), не даём: там нужно нажать кнопку
  length?: number | null
  action: (now: string, next: string) => Promise<Result>
  onDone: (result: Result) => void
  onCancel?: () => void
}

// Форма для действий с кодом: задать, сменить, убрать, открыть им пароли
export function PasscodeForm<Result>({ askNow = false, askNew = false, submit, danger = false, hint, length = null, action, onDone, onCancel }: Props<Result>) {
  const [now, setNow] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const { busy, error, run } = useAction()
  const filled = (!askNow || now !== '') && (!askNew || (next !== '' && again !== ''))
  const code = { secureTextEntry: true, maxLength: 128, autoCapitalize: 'none', autoCorrect: false } as const
  const send = (current = now) =>
    run(async () => {
      if (askNew && next !== again) throw new Error(t('Коды не совпали. Наберите новый код ещё раз'))
      return action(current, next)
    }, onDone)
  const enterNow = (code: string) => {
    setNow(code)
    if (!askNew && !busy && isWhole(code, length)) void send(code)
  }
  useEffect(() => {
    if (error !== null && length !== null) setNow('')
  }, [error, length])
  // Ввод на клавиатуре в последнем поле — то же, что кнопка
  const enter = { submitBehavior: 'submit', onSubmitEditing: () => void (!busy && filled && send()) } as const
  return (
    <>
      {askNow && (
        <Field label={t('Нынешний код')} hint={hint}>
          <Input {...code} {...(askNew ? {} : enter)} autoFocus testID="passcode-current" accessibilityLabel={t('Нынешний код')} value={now} onChangeText={enterNow} />
        </Field>
      )}
      {askNew && (
        <>
          <Field label={t('Новый код')}>
            <Input {...code} testID="passcode-new" accessibilityLabel={t('Новый код')} value={next} onChangeText={setNext} />
          </Field>
          <Field label={t('Ещё раз')} hint={HINT}>
            <Input {...code} {...enter} testID="passcode-repeat" accessibilityLabel={t('Новый код ещё раз')} value={again} onChangeText={setAgain} />
          </Field>
        </>
      )}
      {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
      <Row>
        <Button testID="passcode-submit" variant={danger ? 'danger' : 'primary'} disabled={busy || !filled} onPress={() => void send()}>
          {submit}
        </Button>
        {onCancel !== undefined && (
          <Button variant="soft" disabled={busy} onPress={onCancel}>
            {t('Отмена')}
          </Button>
        )}
      </Row>
    </>
  )
}
