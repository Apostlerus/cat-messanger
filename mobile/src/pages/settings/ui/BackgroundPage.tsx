import { useState } from 'react'
import { t } from '@/shared/lang'
import { usePermits } from '~/features/stay-online'
import { useKot } from '~/entities/messenger'
import { askUnrestricted, isOnline, openCallScreen, openNotices, setOnline } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { Button, Heading, Page, Row, SwitchRow, Text } from '~/shared/ui'

// Уведомления и работа в фоне: сервера у Kot нет, поэтому сообщение приходит, только пока он запущен и на связи.
// Здесь же сказано, что мешает уведомлениям: запрет Android или «Не беспокоить», включённое на другом своём устройстве
export function BackgroundPage({ navigation }: ScreenProps<'Background'>) {
  const [on, setOn] = useState(isOnline() !== false)
  const { profile } = useKot()
  const { allowed, free, ringing } = usePermits()
  return (
    <Page title={t('Уведомления и работа в фоне')} onBack={navigation.goBack} testID="background">
      {!allowed && (
        <>
          <Heading>{t('Android не показывает уведомления Kot')}</Heading>
          <Text>{t('Сообщения приходят, но сказать о них Kot не может. Включите его уведомления в настройках Android.')}</Text>
          <Row>
            <Button testID="notices-settings" onPress={openNotices}>
              {t('Открыть настройки')}
            </Button>
          </Row>
        </>
      )}
      {allowed && !ringing && (
        <>
          <Heading>{t('Звонок на запертом экране')}</Heading>
          <Text>{t('Android показывает звонок только маленьким уведомлением. Чтобы ответить, не отпирая телефон, разрешите Kot уведомления во весь экран.')}</Text>
          <Row>
            <Button testID="call-screen-settings" onPress={openCallScreen}>
              {t('Открыть настройки')}
            </Button>
          </Row>
        </>
      )}
      {profile !== null && profile.state === 'dnd' && (
        <>
          <Heading>{t('У вас «Не беспокоить»')}</Heading>
          <Text testID="notices-quiet">{t('Уведомления приходят без звука. Состояние одно на все ваши устройства: включили на компьютере — тише стало и здесь.')}</Text>
          <Row>
            <Button variant="soft" testID="notices-state" onPress={() => navigation.navigate('Profile')}>
              {t('Сменить состояние')}
            </Button>
          </Row>
        </>
      )}
      <SwitchRow
        testID="online-switch"
        label={t('Оставаться на связи')}
        note={t('Сообщения приходят сразу, и когда Kot закрыт. Android показывает при этом постоянное уведомление «Kot на связи». Батарея расходуется быстрее: пока есть сеть, телефон не засыпает полностью.')}
        value={on}
        onChange={(next) => {
          setOnline(next)
          setOn(next)
        }}
      />
      <Text size="s" tone="muted">
        {t('Сервера у Kot нет, и хранить сообщение для вас негде: оно ждёт у собеседника, пока вы оба не окажетесь в сети. Если выключить, сообщения будут приходить, когда вы открываете Kot.')}
      </Text>
      {on && (
        <>
          <Heading>{t('Когда телефон лежит без дела')}</Heading>
          {free ? (
            <Text testID="unrestricted">{t('Android не ограничивает Kot: сообщения приходят и ночью, и когда телефон долго лежит.')}</Text>
          ) : (
            <>
              <Text>{t('Android бережёт батарею и отключает сеть у всех, кому это не разрешено отдельно. Тогда сообщения придут, только когда вы возьмёте телефон в руки.')}</Text>
              <Row>
                <Button testID="ask-unrestricted" onPress={askUnrestricted}>
                  {t('Разрешить')}
                </Button>
              </Row>
            </>
          )}
        </>
      )}
    </Page>
  )
}
