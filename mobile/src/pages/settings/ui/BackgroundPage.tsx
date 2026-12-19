import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { askUnrestricted, isOnline, isUnrestricted, setOnline } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { Button, Heading, Page, Row, SwitchRow, Text } from '~/shared/ui'

// Работа в фоне: сервера у Kot нет, поэтому сообщение приходит, только пока он запущен и на связи
export function BackgroundPage({ navigation }: ScreenProps<'Background'>) {
  const [on, setOn] = useState(isOnline() !== false)
  const [free, setFree] = useState(isUnrestricted)
  // Разрешение дают в окне системы: вернувшись, смотрим, что решили
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => setFree(isUnrestricted()))
    return () => sub.remove()
  }, [])
  return (
    <Page title="Работа в фоне" onBack={navigation.goBack} testID="background">
      <SwitchRow
        testID="online-switch"
        label="Оставаться на связи"
        note="Сообщения приходят сразу, и когда Kot закрыт. Android показывает при этом постоянное уведомление «Kot на связи». Расход батареи немного больше."
        value={on}
        onChange={(next) => {
          setOnline(next)
          setOn(next)
        }}
      />
      <Text size="s" tone="muted">
        Сервера у Kot нет, и хранить сообщение для вас негде: оно ждёт у собеседника, пока вы оба не окажетесь в сети. Если выключить, сообщения будут приходить, когда вы открываете Kot.
      </Text>
      {on && (
        <>
          <Heading>Когда телефон лежит без дела</Heading>
          {free ? (
            <Text testID="unrestricted">Android не ограничивает Kot: сообщения приходят и ночью, и когда телефон долго лежит.</Text>
          ) : (
            <>
              <Text>Android бережёт батарею и отключает сеть у всех, кому это не разрешено отдельно. Тогда сообщения придут, только когда вы возьмёте телефон в руки.</Text>
              <Row>
                <Button testID="ask-unrestricted" onPress={askUnrestricted}>
                  Разрешить
                </Button>
              </Row>
            </>
          )}
        </>
      )}
    </Page>
  )
}
