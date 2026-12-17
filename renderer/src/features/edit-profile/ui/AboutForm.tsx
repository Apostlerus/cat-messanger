import { useState, type FormEvent } from 'react'
import { updateProfile } from '@/entities/viewer'
import { useAction } from '@/shared/lib'
import { Button, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'

// Столько принимает ядро (core/profiles.js, MAX_ABOUT)
const MAX = 70

// Строка о себе: видна собеседникам в профиле, под именем
export function AboutForm({ about }: { about: string }) {
  const [value, setValue] = useState(about)
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(
      () => updateProfile({ about: value }),
      () => {
        // Ядро сводит пробелы и переводы строк к одному пробелу: показываем строку такой, какой её увидят
        setValue(value.replace(/\s+/gu, ' ').trim())
        setSaved(true)
      }
    )
  }

  return (
    <form onSubmit={submit}>
      <Field label="О себе" htmlFor="about-input" hint={'Одна строка до ' + MAX + ' знаков. Её видят собеседники в вашем профиле. Пустое поле убирает строку.'}>
        <Input
          block
          id="about-input"
          data-testid="about-input"
          value={value}
          maxLength={MAX}
          placeholder="Например, пишу диплом, отвечаю вечером"
          onChange={(evt) => {
            setSaved(false)
            setValue(evt.target.value)
          }}
        />
      </Field>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {saved && error === null && (
          <Text tone="muted" size="s" data-testid="about-saved">
            Сохранено
          </Text>
        )}
        <Button type="submit" data-testid="about-submit" disabled={busy || value.trim() === about}>
          Сохранить
        </Button>
      </DialogActions>
    </form>
  )
}
