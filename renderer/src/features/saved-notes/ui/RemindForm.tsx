import { useState, type FormEvent } from 'react'
import { type CardDraft, type RemindCard, type Repeat } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Field, Input, Row, Select, TextArea } from '@/shared/ui'
import { MAX_REMIND, REPEATS } from '../config/texts'
import { firstGuess, fromField, quickTimes, toField } from '../lib/time'
import { FormActions } from './FormActions'

interface Props {
  card: RemindCard | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Напоминание: о чём, когда и повторять ли
export function RemindForm({ card, onSave, onClose }: Props) {
  const [text, setText] = useState(card === null ? '' : card.text)
  const [when, setWhen] = useState(() => toField(card === null ? firstGuess() : card.at))
  const [repeat, setRepeat] = useState<Repeat>(card === null ? 'none' : card.repeat)
  const { busy, error, run } = useAction()

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(async () => {
      const at = fromField(when)
      if (at === null) throw new Error(t('Выберите, когда напомнить'))
      // Поле показывает минуты, а отложенное напоминание может стоять и посреди минуты: не тронули — время прежнее
      await onSave({ kind: 'remind', text, at: card !== null && when === toField(card.at) ? card.at : at, repeat })
    }, onClose)
  }

  return (
    <form onSubmit={submit} data-testid="card-form" data-kind="remind">
      <Field label={t('О чём напомнить')} htmlFor="remind-text">
        <TextArea
          autoFocus
          id="remind-text"
          data-testid="remind-text"
          rows={3}
          value={text}
          maxLength={MAX_REMIND}
          placeholder={t('Например, позвонить маме')}
          onChange={(evt) => setText(evt.target.value)}
        />
      </Field>
      <Field label={t('Когда')} htmlFor="remind-at" hint={t('Напоминание придёт на все ваши устройства, где Kot запущен. Был выключен — покажет при следующем запуске.')}>
        <Input block id="remind-at" data-testid="remind-at" type="datetime-local" value={when} onChange={(evt) => setWhen(evt.target.value)} />
      </Field>
      <Row>
        {quickTimes().map(({ id, label, at }) => (
          <Button key={id} size="s" variant="soft" data-testid="remind-quick" data-quick={id} onClick={() => setWhen(toField(at))}>
            {label}
          </Button>
        ))}
      </Row>
      <Field label={t('Повторять')} htmlFor="remind-repeat">
        <Select block id="remind-repeat" data-testid="remind-repeat" value={repeat} onChange={(evt) => setRepeat(evt.target.value as Repeat)}>
          {REPEATS.map(({ id, choice }) => (
            <option key={id} value={id}>
              {choice}
            </option>
          ))}
        </Select>
      </Field>
      <FormActions busy={busy} error={error} empty={text.trim() === ''} onClose={onClose} />
    </form>
  )
}
