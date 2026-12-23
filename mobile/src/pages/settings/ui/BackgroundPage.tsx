import { useState } from 'react'
import { usePermits } from '~/features/stay-online'
import { useKot } from '~/entities/messenger'
import { askUnrestricted, isOnline, openNotices, setOnline } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { Button, Heading, Page, Row, SwitchRow, Text } from '~/shared/ui'

// Уведомления и работа в фоне: сервера у Kot нет, поэтому сообщение приходит, только пока он запущен и на связи.
// Здесь же сказано, что мешает уведомлениям: запрет Android или «Не беспокоить», включённое на другом своём устройстве
export function BackgroundPage({ navigation }: ScreenProps<'Background'>) {
  const [on, setOn] = useState(isOnline() !== false)
  const { profile } = useKot()
  const { allowed, free } = usePermits()
  return (
    <Page title="Уведомления и работа в фоне" onBack={navigation.goBack} testID="background">
      {!allowed && (
        <>
          <Heading>Android не показывает уведомления Kot</Heading>
          <Text>Сообщения приходят, но сказать о них Kot не может. Включите его уведомления в настройках Android.</Text>
          <Row>
            <Button testID="notices-settings" onPress={openNotices}>
              Открыть настройки
            </Button>
          </Row>
        </>
      )}
      {profile !== null && profile.state === 'dnd' && (
        <>
          <Heading>У вас «Не беспокоить»</Heading>
          <Text testID="notices-quiet">Уведомления приходят без звука. Состояние одно на все ваши устройства: включили на компьютере — тише стало и здесь.</Text>
          <Row>
            <Button variant="soft" testID="notices-state" onPress={() => navigation.navigate('Profile')}>
              Сменить состояние
            </Button>
          </Row>
        </>
      )}
      <SwitchRow
        testID="online-switch"
        label="Оставаться на связи"
        note="Сообщения приходят сразу, и когда Kot закрыт. Android показывает при этом постоянное уведомление «Kot на связи». Батарея расходуется быстрее: пока есть сеть, телефон не засыпает полностью."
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
