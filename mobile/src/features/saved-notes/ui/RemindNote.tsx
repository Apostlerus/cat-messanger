import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { describeRemind, useReached } from '@/features/saved-notes'
import { finishReminder, snoozeReminder, type RemindCard } from '@/entities/message'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { EmojiText } from '~/shared/emoji'
import { Attachment, AttachmentAction, ErrorText, Text } from '~/shared/ui'
import { SnoozeSheet } from './SnoozeSheet'

interface Props {
  chatId: string
  pos: number
  card: RemindCard
  onEdit?: () => void
  onLongPress: () => void
}

// Напоминание: когда, повторяется ли, о чём. «Готово» и «Отложить» действуют на всех своих устройствах
export function RemindNote({ chatId, pos, card, onEdit, onLongPress }: Props) {
  const { busy, error, run } = useAction()
  const [snoozing, setSnoozing] = useState(false)
  const { state, title, meta } = describeRemind(card, useReached(card.at))
  const done = state === 'done'
  return (
    <View testID="card-remind">
      <Attachment
        icon={done ? 'Check' : 'Bell'}
        label={done ? t('Выполнено') : t('Напоминание')}
        title={
          <Text weight="medium" tone={state === 'due' ? 'warning' : 'normal'} testID="card-title">
            {title}
          </Text>
        }
        meta={meta}
        onLongPress={onLongPress}
        actions={
          onEdit !== undefined && (
            <>
              {!done && (
                <AttachmentAction disabled={busy} testID="remind-done" onPress={() => run(() => finishReminder(chatId, pos))}>
                  {t('Готово')}
                </AttachmentAction>
              )}
              {state === 'due' && (
                <AttachmentAction disabled={busy} testID="remind-snooze" onPress={() => setSnoozing(true)}>
                  {t('Отложить')}
                </AttachmentAction>
              )}
              <AttachmentAction testID="card-edit" onPress={onEdit}>
                {t('Изменить')}
              </AttachmentAction>
            </>
          )
        }
      />
      <Text testID="card-text" tone={done ? 'muted' : 'normal'} style={[s.text, done && s.done]}>
        <EmojiText text={card.text} />
      </Text>
      {error !== null && <ErrorText testID="card-error">{error}</ErrorText>}
      {snoozing && <SnoozeSheet onPick={(until) => run(() => snoozeReminder(chatId, pos, until))} onClose={() => setSnoozing(false)} />}
    </View>
  )
}

const s = StyleSheet.create({
  text: { marginTop: 4 },
  done: { textDecorationLine: 'line-through' }
})
