import { type DeviceInfo } from '@/entities/device'
import { t } from '@/shared/lang'
import { Button, ErrorText, Row, SwitchItem } from '@/shared/ui'
import { useRevoke } from '../model/useRevoke'
import s from './RevokeDevice.module.css'

interface Props {
  device: DeviceInfo
  // Другие свои устройства, подключённые через это
  connected: DeviceInfo[]
}

// Отозвать своё устройство: кнопка и вопрос «точно?» перед тем, как отзыв уйдёт
export function RevokeDevice({ device, connected }: Props) {
  const revoke = useRevoke(device, connected)
  return (
    <>
      {!revoke.asking ? (
        <Button variant="dangerOutline" size="s" data-testid="device-revoke" onClick={revoke.ask}>
          {t('Отозвать')}
        </Button>
      ) : (
        <div className={s.confirm}>
          <p>{revoke.question}</p>
          {revoke.choice.length > 0 && (
            <div className={s.connected} data-testid="revoke-connected">
              <p>{revoke.choiceNote}</p>
              {revoke.choice.map((other) => (
                <SwitchItem key={other.key} label={other.name} hint={other.hint} checked={other.own} disabled={revoke.busy} onChange={(mine) => revoke.mark(other.key, mine)} data-testid="revoke-own" />
              ))}
            </div>
          )}
          <Row>
            <Button variant="danger" size="s" data-testid="device-revoke-confirm" disabled={revoke.busy} onClick={revoke.submit}>
              {revoke.label}
            </Button>
            <Button variant="soft" autoFocus size="s" disabled={revoke.busy} onClick={revoke.cancel}>
              {t('Отмена')}
            </Button>
          </Row>
        </div>
      )}
      {revoke.error !== null && <ErrorText data-testid="device-error">{revoke.error}</ErrorText>}
    </>
  )
}
