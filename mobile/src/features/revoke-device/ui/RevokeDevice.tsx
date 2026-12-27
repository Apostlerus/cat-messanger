import { type DeviceInfo } from '@/entities/device'
import { useRevoke } from '@/features/revoke-device'
import { t } from '@/shared/lang'
import { Button, ErrorText, Row, Sheet, SwitchRow, Text } from '~/shared/ui'

interface Props {
  device: DeviceInfo
  // Другие свои устройства, подключённые через это
  connected: DeviceInfo[]
}

// Отозвать своё устройство: кнопка и панель с вопросом «точно?» перед тем, как отзыв уйдёт
export function RevokeDevice({ device, connected }: Props) {
  const revoke = useRevoke(device, connected)
  return (
    <>
      <Row>
        <Button variant="dangerOutline" testID="device-revoke" onPress={revoke.ask}>
          {t('Отозвать')}
        </Button>
      </Row>
      {revoke.asking && (
        <Sheet
          title={t('Отозвать устройство')}
          testID="revoke-sheet"
          onClose={revoke.cancel}
          footer={
            <>
              {revoke.error !== null && <ErrorText testID="device-error">{revoke.error}</ErrorText>}
              <Row>
                <Button variant="danger" testID="device-revoke-confirm" disabled={revoke.busy} onPress={revoke.submit}>
                  {revoke.label}
                </Button>
                <Button variant="soft" disabled={revoke.busy} onPress={revoke.cancel}>
                  {t('Отмена')}
                </Button>
              </Row>
            </>
          }
        >
          <Text testID="revoke-question">{revoke.question}</Text>
          {revoke.choice.length > 0 && (
            <>
              <Text testID="revoke-connected" style={{ marginTop: 10 }}>
                {revoke.choiceNote}
              </Text>
              {revoke.choice.map((other) => (
                <SwitchRow key={other.key} label={other.name} note={other.hint} value={other.own} disabled={revoke.busy} onChange={(mine) => revoke.mark(other.key, mine)} testID="revoke-own" />
              ))}
            </>
          )}
        </Sheet>
      )}
    </>
  )
}
