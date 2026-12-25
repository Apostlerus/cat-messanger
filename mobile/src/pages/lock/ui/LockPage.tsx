import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { eraseDevice, isWhole, unlock, type Ring, type SetupState } from '@/entities/identity'
import { onCoreEvent } from '@/shared/api'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Peek, Winter } from '~/features/new-year'
import { Button, CardPage, ErrorText, Icon, Input, Row, Text, Title, useColors } from '~/shared/ui'

interface Props {
  state: SetupState
  onState: (state: SetupState) => void
}

// Kot заблокирован. Окно не знает ни чатов, ни имён: движок их ему не отдаёт
export function LockPage({ state, onState }: Props) {
  const c = useColors()
  const [passcode, setPasscode] = useState('')
  const [ring, setRing] = useState<Ring>(state.ring ?? null)
  const [fatal, setFatal] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  useEffect(
    () =>
      onCoreEvent((message) => {
        if (message.event === 'ring') setRing(message.data.ring)
        else if (message.event === 'fatal') setFatal(message.data.text)
      }),
    []
  )
  // Неверный код стирается: его всё равно набирают заново
  useEffect(() => {
    if (error !== null) setPasscode('')
  }, [error])

  const check = (code: string) => {
    if (!busy && code !== '') void run(() => unlock(code), onState)
  }
  const submit = () => check(passcode)
  // Код набран целиком — проверяем сразу, без кнопки
  const enter = (code: string) => {
    setPasscode(code)
    if (isWhole(code, state.length)) check(code)
  }
  return (
    <CardPage testID="lock" behind={<Winter />} above={(free) => <Peek free={free} />}>
      <View style={{ alignSelf: 'center' }}>
        <Icon name="Lock" size={44} color={c.accent} />
      </View>
      <Title style={{ textAlign: 'center' }}>{t('Kot заблокирован')}</Title>
      {ring === 'ringing' && <Text tone="accent" weight="medium">{t('Вам звонят')}</Text>}
      {ring === 'missed' && <Text>{t('Есть пропущенный звонок')}</Text>}
      {fatal !== null && <ErrorText>{fatal}</ErrorText>}
      <Input secureTextEntry autoFocus testID="unlock-input" accessibilityLabel={t('Код-пароль')} placeholder={t('Код-пароль')} value={passcode} maxLength={128} autoCapitalize="none" autoCorrect={false} onChangeText={enter} onSubmitEditing={submit} submitBehavior="submit" />
      <Button block testID="unlock-submit" disabled={busy || passcode === ''} onPress={submit}>
        {busy ? t('Проверяем…') : t('Разблокировать')}
      </Button>
      {error !== null && <ErrorText testID="unlock-error">{error}</ErrorText>}
      <Forgot onState={onState} />
    </CardPage>
  )
}

// Код забыт. Восстановить его нельзя, можно только начать на этом устройстве заново
function Forgot({ onState }: { onState: (state: SetupState) => void }) {
  const [step, setStep] = useState<'closed' | 'told' | 'sure'>('closed')
  const { busy, error, run } = useAction()
  if (step === 'closed') {
    return (
      <Button variant="soft" testID="forgot" onPress={() => setStep('told')}>
        {t('Забыли код?')}
      </Button>
    )
  }
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <Text size="s">
        {t('Восстановить код нельзя: данные зашифрованы, и без него их не прочтёт никто. Можно стереть с этого устройства личность и переписку и начать заново.')}
      </Text>
      <Text size="s">
        {t('Если у вас есть другое устройство, чаты на нём останутся. Подключите телефон к нему ещё раз, а прежнюю запись отзовите в «Моих устройствах».')}
      </Text>
      <Text size="s" tone="danger">
        {t('Если устройство единственное, ваш адрес и вся переписка на нём пропадут навсегда.')}
      </Text>
      <Text size="s">{t('Файлы, которые вы сохраняли из чатов, лежат в «Загрузках» и в «Картинках», в папке Kot. Их Kot не стирает.')}</Text>
      <Row>
        {step === 'told' ? (
          <Button variant="dangerOutline" testID="erase" onPress={() => setStep('sure')}>
            {t('Стереть данные')}
          </Button>
        ) : (
          <Button variant="danger" testID="erase-confirm" disabled={busy} onPress={() => run(eraseDevice, onState)}>
            {busy ? t('Стираем…') : t('Да, стереть навсегда')}
          </Button>
        )}
        <Button variant="soft" disabled={busy} onPress={() => setStep('closed')}>
          {t('Отмена')}
        </Button>
      </Row>
      {error !== null && <ErrorText>{error}</ErrorText>}
    </View>
  )
}
