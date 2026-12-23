import { useState, type FormEvent } from 'react'
import { renameSelf } from '@/entities/viewer'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'

interface Props {
  // Нынешнее имя; пустая строка — имени нет
  name: string
}

// Как человек называет себя. Это имя уходит в чаты: его видят собеседники
export function RenameSelfForm({ name }: Props) {
  const [value, setValue] = useState(name)
  // Сохранили — пишем об этом, пока имя снова не начали править
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      () => renameSelf(value),
      () => {
        // Ядро убирает лишние пробелы: показываем имя таким, каким его увидят
        setValue(value.replace(/\s+/gu, ' ').trim())
        setSaved(true)
      }
    )
  }

  return (
    <form onSubmit={submit}>
      <Field
        label={t('Как вас зовут')}
        htmlFor="my-name-input"
        hint={t('Это имя увидят ваши собеседники вместо адреса. Оно ничего не доказывает: назваться так может кто угодно, отличает вас только адрес. Пустое поле убирает имя.')}
      >
        <Input
          block
          id="my-name-input"
          data-testid="my-name-input"
          value={value}
          maxLength={64}
          placeholder={t('Например, Алиса')}
          onChange={(evt) => {
            setSaved(false)
            setValue(evt.target.value)
          }}
        />
      </Field>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {saved && error === null && (
          <Text tone="muted" size="s" data-testid="my-name-saved">
            {t('Сохранено')}
          </Text>
        )}
        <Button type="submit" data-testid="my-name-submit" disabled={busy || value.trim() === name}>
          {t('Сохранить')}
        </Button>
      </DialogActions>
    </form>
  )
}
