import { useState } from 'react'
import { renameGroup } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Field, Input, MenuRow, Row } from '~/shared/ui'

// Переименовать группу: строка, а по ней — поле с новым названием
export function RenameGroup({ id, title }: { id: string; title: string }) {
  const [renaming, setRenaming] = useState(false)
  const [value, setValue] = useState(title)
  const { busy, error, run } = useAction()

  if (!renaming) {
    return (
      <MenuRow
        icon="Pencil"
        label={t('Переименовать')}
        testID="group-rename"
        onPress={() => {
          setValue(title)
          setRenaming(true)
        }}
      />
    )
  }
  const save = () => run(() => renameGroup(id, value), () => setRenaming(false))
  return (
    <>
      <Field label={t('Название группы')}>
        <Input autoFocus testID="group-rename-input" value={value} maxLength={64} returnKeyType="done" onChangeText={setValue} onSubmitEditing={() => value.trim() !== '' && save()} />
      </Field>
      <Row>
        <Button testID="group-rename-submit" disabled={busy || value.trim() === ''} onPress={save}>
          {t('Сохранить')}
        </Button>
        <Button variant="soft" disabled={busy} onPress={() => setRenaming(false)}>
          {t('Отмена')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="group-error">{error}</ErrorText>}
    </>
  )
}
