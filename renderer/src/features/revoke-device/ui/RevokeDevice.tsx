import { useState } from 'react'
import { revokeDevice, type DeviceInfo } from '@/entities/device'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row } from '@/shared/ui'
import s from './RevokeDevice.module.css'

// Отозвать своё устройство: кнопка и вопрос «точно?» перед тем, как отзыв уйдёт
export function RevokeDevice({ device }: { device: DeviceInfo }) {
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run } = useAction()

  return (
    <>
      {!confirm ? (
        <Button variant="dangerOutline" size="s" data-testid="device-revoke" onClick={() => setConfirm(true)}>
          Отозвать
        </Button>
      ) : (
        <div className={s.confirm}>
          <p>
            Отозвать «{device.name}»? Писать от вашего имени оно больше не сможет. Вернуть его можно будет только новым
            подключением.
          </p>
          <Row>
            <Button
              variant="danger"
              size="s"
              data-testid="device-revoke-confirm"
              disabled={busy}
              onClick={() => run(() => revokeDevice(device.device), () => setConfirm(false))}
            >
              Отозвать
            </Button>
            <Button variant="soft" size="s" disabled={busy} onClick={() => setConfirm(false)}>
              Отмена
            </Button>
          </Row>
        </div>
      )}
      {error !== null && <ErrorText data-testid="device-error">{error}</ErrorText>}
    </>
  )
}
