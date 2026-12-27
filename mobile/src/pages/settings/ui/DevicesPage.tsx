import { useState } from 'react'
import { View } from 'react-native'
import { attestDevice, connectedThrough, listNotes, manageable } from '@/entities/device'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { DeviceCard } from '~/entities/device'
import { useKot } from '~/entities/messenger'
import { RenameDevice } from '~/features/rename-device'
import { RevokeDevice } from '~/features/revoke-device'
import { CopyButton } from '~/shared/clipboard'
import { pasteText } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { ScanQrButton, ShowQrButton } from '~/shared/qr'
import { Button, Code, ErrorText, Heading, Input, Page, Row, Text } from '~/shared/ui'

// «Мои устройства»: все устройства с этой личностью и то, что с ними можно сделать
export function DevicesPage({ navigation }: ScreenProps<'Devices'>) {
  const { devices: list } = useKot()
  const active = list !== null && manageable(list)
  return (
    <Page title={t('Мои устройства')} onBack={navigation.goBack} testID="devices">
      {list === null ? (
        <Text tone="muted">{t('Загружаем…')}</Text>
      ) : (
        <>
          <Text size="s" tone="muted">
            {t('Устройства с вашей личностью. У всех один адрес и одни чаты. Порядок сообщений в чате закрепляют все устройства его участников, поэтому заброшенное устройство лучше отозвать.')}
          </Text>
          {listNotes(list).map(({ kind, text }) => (
            <Text key={kind} size="s" tone="warning" testID={'devices-' + kind} style={{ marginTop: 10 }}>
              {text}
            </Text>
          ))}
          {list.devices.map((device) => (
            <DeviceCard key={device.device} device={device} silentAfter={list.silentAfter}>
              {/* Своё имя меняет только само устройство; отзывают — другие, и только с неотозванного */}
              {active && device.current && <RenameDevice device={device} />}
              {active && !device.current && device.revoke === null && <RevokeDevice device={device} connected={connectedThrough(list, device)} />}
            </DeviceCard>
          ))}
          {active && (
            <View style={{ marginTop: 12 }}>
              <Attest />
            </View>
          )}
        </>
      )}
    </Page>
  )
}

// Подключить ещё одно своё устройство: вставить запрос, который оно показывает, и выдать на него ответ
function Attest() {
  const [open, setOpen] = useState(false)
  const [request, setRequest] = useState('')
  const [response, setResponse] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  if (!open) {
    return (
      <Row>
        <Button testID="device-add" onPress={() => setOpen(true)}>
          {t('Подключить ещё одно устройство')}
        </Button>
      </Row>
    )
  }
  if (response !== null) {
    return (
      <>
        <Heading>{t('Ответ готов')}</Heading>
        <Text>{t('Вставьте его на новом устройстве и не закрывайте Kot здесь, пока новое не появится в списке выше:')}</Text>
        <Code testID="attest-response">{response}</Code>
        <Row>
          <CopyButton text={response} label={t('Скопировать ответ')} />
          <ShowQrButton text={response} title={t('Ответ новому устройству')} hint={t('На новом устройстве, во втором шаге подключения: «Сканировать QR». Код крупный: поднесите камеру поближе.')} testID="attest-response-qr" />
        </Row>
      </>
    )
  }
  return (
    <>
      <Heading>{t('Подключить ещё одно устройство')}</Heading>
      <Text>{t('Запустите Kot на новом устройстве и выберите «Это моё второе устройство». Оно покажет запрос. Вставьте его сюда:')}</Text>
      <Input code multiline testID="attest-request" value={request} placeholder={t('53 знака')} onChangeText={setRequest} style={{ marginTop: 8 }} />
      <Text size="s" tone="warning" style={{ marginTop: 8 }}>
        {t('Берите только запрос, который сами видите на экране своего нового устройства. Запрос, который вам прислали, брать нельзя: устройство, показавшее запрос, получит все ваши чаты и сможет писать от вашего имени.')}
      </Text>
      {error !== null && <ErrorText testID="attest-error">{error}</ErrorText>}
      <Row>
        <Button testID="attest-submit" disabled={busy || request.trim() === ''} onPress={() => run(() => attestDevice(request), setResponse)}>
          {t('Выдать ответ')}
        </Button>
        <ScanQrButton testID="attest-scan" onRead={setRequest} />
        <Button variant="soft" onPress={() => void pasteText().then(setRequest)}>
          {t('Вставить')}
        </Button>
      </Row>
    </>
  )
}
