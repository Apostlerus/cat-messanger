import { useState } from 'react'
import { renameDevice, type DeviceInfo } from '@/entities/device'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Input, Row } from '~/shared/ui'

// Переименовать это устройство: кнопка, а по ней — поле с новым именем
export function RenameDevice({ device }: { device: DeviceInfo }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(device.name)
  const { busy, error, run } = useAction()
  const save = () => void run(() => renameDevice(name), () => setRenaming(false))

  if (!renaming) {
    return (
      <Row>
        <Button
          variant="soft"
          testID="device-rename"
          onPress={() => {
            setName(device.name)
            setRenaming(true)
          }}
        >
          {t('Переименовать')}
        </Button>
      </Row>
    )
  }
  return (
    <>
      <Input autoFocus testID="device-rename-input" accessibilityLabel={t('Имя устройства')} value={name} maxLength={64} returnKeyType="done" onChangeText={setName} onSubmitEditing={() => name.trim() !== '' && save()} style={{ marginTop: 8 }} />
      {error !== null && <ErrorText testID="device-error">{error}</ErrorText>}
      <Row>
        <Button testID="device-rename-submit" disabled={busy || name.trim() === ''} onPress={save}>
          {t('Сохранить')}
        </Button>
        <Button variant="soft" disabled={busy} onPress={() => setRenaming(false)}>
          {t('Отмена')}
        </Button>
      </Row>
    </>
  )
}
