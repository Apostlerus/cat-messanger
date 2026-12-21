import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { attestDevice, isAccepted, type DeviceInfo } from '@/entities/device'
import { formatSeen, useAction } from '@/shared/lib'
import { useKot } from '~/entities/messenger'
import { CopyButton } from '~/shared/clipboard'
import { pasteText } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { ScanQrButton, ShowQrButton } from '~/shared/qr'
import { Button, Code, ErrorText, Heading, Input, Page, Row, Text, useColors } from '~/shared/ui'

// Свои устройства и подключение ещё одного. Отзывают устройства пока на компьютере
export function DevicesPage({ navigation }: ScreenProps<'Devices'>) {
  const { devices } = useKot()
  return (
    <Page title="Мои устройства" onBack={navigation.goBack} testID="devices">
      {devices === null ? (
        <Text tone="muted">Загружаем…</Text>
      ) : (
        <>
          {devices.devices.map((device) => (
            <Device key={device.device} device={device} />
          ))}
          <Attest />
          <Heading>Отозвать устройство</Heading>
          <Text size="s" tone="muted">
            Потерянное или проданное устройство отзывают в Kot на компьютере: «Настройки» → «Мои устройства».
          </Text>
        </>
      )}
    </Page>
  )
}

function Device({ device }: { device: DeviceInfo }) {
  const c = useColors()
  const note = device.revoke === 'done' ? 'отозвано' : device.revoke === 'pending' ? 'отзыв ещё не во всех чатах' : !isAccepted(device) ? 'подключается' : device.current ? 'в сети сейчас' : formatSeen(device.seen)
  return (
    <View testID="device" style={[s.device, { borderColor: c.border }]}>
      <Text weight="medium">
        {device.name}
        {device.current && <Text tone="accent"> · это устройство</Text>}
      </Text>
      <Text size="s" tone={device.silent ? 'warning' : 'muted'}>
        {note} · ключ {device.device.slice(0, 8)}
      </Text>
    </View>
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
          Подключить ещё одно устройство
        </Button>
      </Row>
    )
  }
  if (response !== null) {
    return (
      <>
        <Heading>Ответ готов</Heading>
        <Text>Вставьте его на новом устройстве и не закрывайте Kot здесь, пока новое не появится в списке выше:</Text>
        <Code testID="attest-response">{response}</Code>
        <Row>
          <CopyButton text={response} label="Скопировать ответ" />
          <ShowQrButton text={response} title="Ответ новому устройству" hint="На новом устройстве, во втором шаге подключения: «Сканировать QR». Код крупный: поднесите камеру поближе." testID="attest-response-qr" />
        </Row>
      </>
    )
  }
  return (
    <>
      <Heading>Подключить ещё одно устройство</Heading>
      <Text>Запустите Kot на новом устройстве и выберите «Это моё второе устройство». Оно покажет запрос. Вставьте его сюда:</Text>
      <Input code multiline testID="attest-request" value={request} placeholder="53 знака" onChangeText={setRequest} style={{ marginTop: 8 }} />
      <Text size="s" tone="warning" style={{ marginTop: 8 }}>
        Берите только запрос, который сами видите на экране своего нового устройства. Запрос, который вам прислали, брать нельзя: устройство, показавшее запрос, получит все ваши чаты и сможет писать от вашего имени.
      </Text>
      {error !== null && <ErrorText testID="attest-error">{error}</ErrorText>}
      <Row>
        <Button testID="attest-submit" disabled={busy || request.trim() === ''} onPress={() => run(() => attestDevice(request), setResponse)}>
          Выдать ответ
        </Button>
        <ScanQrButton testID="attest-scan" onRead={setRequest} />
        <Button variant="soft" onPress={() => void pasteText().then(setRequest)}>
          Вставить
        </Button>
      </Row>
    </>
  )
}

const s = StyleSheet.create({
  device: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 }
})
