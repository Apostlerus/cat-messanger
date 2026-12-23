import { useState, type FormEvent } from 'react'
import { renameGroup } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Input, Row } from '@/shared/ui'
import s from './RenameGroup.module.css'

// Переименовать группу: кнопка, а по ней — поле с новым названием
export function RenameGroup({ id, title }: { id: string; title: string }) {
  const [renaming, setRenaming] = useState(false)
  const [value, setValue] = useState(title)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      () => renameGroup(id, value),
      () => setRenaming(false)
    )
  }

  if (!renaming) {
    return (
      <Button
        variant="soft"
        size="s"
        data-testid="group-rename"
        onClick={() => {
          setValue(title)
          setRenaming(true)
        }}
      >
        {t('Переименовать')}
      </Button>
    )
  }
  return (
    <>
      <Row as="form" onSubmit={submit}>
        <Input className={s.input} data-testid="group-rename-input" value={value} maxLength={64} autoFocus onChange={(evt) => setValue(evt.target.value)} />
        <Button type="submit" size="s" data-testid="group-rename-submit" disabled={busy || value.trim() === ''}>
          {t('Сохранить')}
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="group-error">{error}</ErrorText>}
    </>
  )
}
