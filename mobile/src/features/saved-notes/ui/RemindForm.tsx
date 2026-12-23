import { useState } from 'react'
import { Keyboard } from 'react-native'
import { firstGuess, MAX_REMIND, quickTimes, REPEATS } from '@/features/saved-notes'
import { type CardDraft, type RemindCard, type Repeat } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatDay, formatMoment, formatTime, useAction } from '@/shared/lib'
import { pickMoment } from '~/shared/native'
import { Button, Field, Input, OptionRow, Row, Text, useColors } from '~/shared/ui'
import { FormActions } from './FormActions'

interface Props {
  card: RemindCard | null
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

// Напоминание: о чём, когда и повторять ли. День и час выбирают в окошках самого Android
export function RemindForm({ card, onSave, onClose }: Props) {
  const { dark } = useColors()
  const [text, setText] = useState(card === null ? '' : card.text)
  const [at, setAt] = useState(() => (card === null ? firstGuess() : card.at))
  const [repeat, setRepeat] = useState<Repeat>(card === null ? 'none' : card.repeat)
  const { busy, error, run } = useAction()
  const pick = (kind: 'date' | 'time') => () => {
    Keyboard.dismiss()
    run(
      () => pickMoment(kind, at, dark),
      (next) => void (next !== null && setAt(next))
    )
  }

  return (
    <>
      <Field label={t('О чём напомнить')}>
        <Input multiline testID="remind-text" accessibilityLabel={t('О чём напомнить')} placeholder={t('Например, позвонить маме')} value={text} maxLength={MAX_REMIND} onChangeText={setText} />
      </Field>
      <Field label={t('Когда')} hint={t('Напоминание придёт на все ваши устройства. Этот телефон напомнит, даже если Kot закрыт.')}>
        <Text weight="bold" testID="remind-at">
          {formatMoment(at)}
        </Text>
        <Row>
          <Button variant="soft" testID="remind-date" onPress={pick('date')}>
            {t('День: {day}', { day: formatDay(at) })}
          </Button>
          <Button variant="soft" testID="remind-time" onPress={pick('time')}>
            {t('Час: {time}', { time: formatTime(at) })}
          </Button>
        </Row>
        <Row>
          {quickTimes().map(({ id, label, at: moment }) => (
            <Button key={id} variant="soft" testID={'remind-quick-' + id} onPress={() => setAt(moment)}>
              {label}
            </Button>
          ))}
        </Row>
      </Field>
      <Field label={t('Повторять')}>
        {REPEATS.map(({ id, choice }) => (
          <OptionRow key={id} label={choice} selected={repeat === id} testID={'remind-repeat-' + id} onPress={() => setRepeat(id)} />
        ))}
      </Field>
      <FormActions busy={busy} error={error} empty={text.trim() === ''} onSave={() => run(() => onSave({ kind: 'remind', text, at, repeat }), onClose)} onClose={onClose} />
    </>
  )
}
