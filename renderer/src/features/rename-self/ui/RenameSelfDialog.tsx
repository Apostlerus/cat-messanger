import { useState, type FormEvent } from 'react'
import { renameSelf } from '@/entities/viewer'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Field, Input } from '@/shared/ui'

interface Props {
  // Нынешнее имя; пустая строка — имени нет
  name: string
  onClose: () => void
}

// Как человек называет себя. Это имя уходит в чаты: его видят собеседники
export function RenameSelfDialog({ name, onClose }: Props) {
  const [value, setValue] = useState(name)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => renameSelf(value), onClose)
  }

  return (
    <Dialog title="Моё имя" onClose={onClose}>
      <form onSubmit={submit}>
        <Field
          label="Как вас зовут"
          htmlFor="my-name-input"
          hint="Это имя увидят ваши собеседники вместо адреса. Оно ничего не доказывает: назваться так может кто угодно, отличает вас только адрес. Пустое поле убирает имя."
        >
          <Input
            block
            id="my-name-input"
            data-testid="my-name-input"
            value={value}
            maxLength={64}
            autoFocus
            placeholder="Например, Алиса"
            onChange={(evt) => setValue(evt.target.value)}
          />
        </Field>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions>
          <Button variant="soft" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" data-testid="my-name-submit" disabled={busy}>
            Сохранить
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
