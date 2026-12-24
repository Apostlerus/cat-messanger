import { useState } from 'react'
import { revokeDevice, type DeviceInfo } from '@/entities/device'
import { t } from '@/shared/lang'
import { formatDevices, useAction } from '@/shared/lib'
import { Button, ErrorText, Row, SwitchItem } from '@/shared/ui'
import s from './RevokeDevice.module.css'

interface Props {
  device: DeviceInfo
  // Другие свои устройства, подключённые через это
  connected: DeviceInfo[]
}

// Отозвать своё устройство: кнопка и вопрос «точно?» перед тем, как отзыв уйдёт.
// Если через отзываемое подключены другие, человек отмечает среди них свои: остальные отзываются вместе с ним.
// Сами по себе они не отмечены: если устройство украли, вор мог подключить через него своё
export function RevokeDevice({ device, connected }: Props) {
  const [confirm, setConfirm] = useState(false)
  const [own, setOwn] = useState<string[]>([])
  const { busy, error, run } = useAction()

  const others = connected.map((other) => other.device).filter((key) => !own.includes(key))
  const mark = (key: string, mine: boolean) => setOwn((keys) => (mine ? [...keys, key] : keys.filter((other) => other !== key)))
  const open = () => {
    setOwn([])
    setConfirm(true)
  }
  const submit = () =>
    revokeDevice(
      device.device,
      connected.map((other) => other.device).filter((key) => own.includes(key)),
      others
    )

  return (
    <>
      {!confirm ? (
        <Button variant="dangerOutline" size="s" data-testid="device-revoke" onClick={open}>
          {t('Отозвать')}
        </Button>
      ) : (
        <div className={s.confirm}>
          <p>
            {t('Отозвать «{name}»? Писать от вашего имени оно больше не сможет, а ключи всех чатов сменятся: новых сообщений оно не прочтёт. То, что на нём уже есть, на нём и останется. Вернуть его можно будет только новым подключением.', { name: device.name })}
          </p>
          {connected.length > 0 && (
            <div className={s.connected} data-testid="revoke-connected">
              <p>
                {t('Через него подключены и другие устройства. Отметьте свои: неотмеченные будут отозваны вместе с ним. Если устройство украли, через него могли подключить чужое.')}
              </p>
              {connected.map((other) => (
                <SwitchItem
                  key={other.device}
                  label={other.name}
                  hint={t('ключ {key}{note}', { key: other.device.slice(0, 8), note: own.includes(other.device) ? t(' · моё, останется') : t(' · будет отозвано') })}
                  checked={own.includes(other.device)}
                  disabled={busy}
                  onChange={(mine) => mark(other.device, mine)}
                  data-testid="revoke-own"
                />
              ))}
            </div>
          )}
          <Row>
            <Button variant="danger" size="s" data-testid="device-revoke-confirm" disabled={busy} onClick={() => run(submit, () => setConfirm(false))}>
              {others.length === 0 ? t('Отозвать') : t('Отозвать {devices}', { devices: formatDevices(others.length + 1) })}
            </Button>
            <Button variant="soft" autoFocus size="s" disabled={busy} onClick={() => setConfirm(false)}>
              {t('Отмена')}
            </Button>
          </Row>
        </div>
      )}
      {error !== null && <ErrorText data-testid="device-error">{error}</ErrorText>}
    </>
  )
}
