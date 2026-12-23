import { useState, type FormEvent } from 'react'
import { renameDevice, type DeviceInfo } from '@/entities/device'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Input, Row } from '@/shared/ui'
import s from './RenameDevice.module.css'

// Переименовать это устройство: кнопка, а по ней — поле с новым именем
export function RenameDevice({ device }: { device: DeviceInfo }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(device.name)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => renameDevice(name), () => setRenaming(false))
  }

  return (
    <>
      {!renaming ? (
        <Button variant="soft" size="s" data-testid="device-rename" onClick={() => setRenaming(true)}>
          {t('Переименовать')}
        </Button>
      ) : (
        <Row as="form" onSubmit={submit}>
          <Input
            className={s.input}
            data-testid="device-rename-input"
            value={name}
            maxLength={64}
            autoFocus
            onChange={(evt) => setName(evt.target.value)}
          />
          <Button type="submit" size="s" className={s.submit} data-testid="device-rename-submit" disabled={busy || name.trim() === ''}>
            {t('Сохранить')}
          </Button>
        </Row>
      )}
      {error !== null && <ErrorText data-testid="device-error">{error}</ErrorText>}
    </>
  )
}
