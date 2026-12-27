import { useState } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useReminders } from '@/features/saved-notes'
import { finishReminder, snoozeReminder, type DueReminder } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatMoment, useAction } from '@/shared/lib'
import { EmojiText } from '~/shared/emoji'
import { useNav } from '~/shared/nav'
import { AttachmentAction, ErrorText, Notice, Text } from '~/shared/ui'
import { SnoozeSheet } from './SnoozeSheet'

// Больше напоминаний разом полоса не показывает: переписку под ней должно быть видно. Если экран низкий для своего
// шрифта — шрифт крупный или телефон лежит на боку, — хватит и одного
const MANY = 3
const LOW = 560
// Уже этого текст напоминания не сжимается: «Готово» и «Отложить» вместе уходят под него. Растёт вместе со шрифтом.
// Именно minWidth: flexBasis единственному растущему элементу ряда Yoga обнуляет, и до переноса дело не доходит
const LEAST = 130

// Сработавшие напоминания: полоса под заголовком списка чатов и открытого чата. Стоит, пока не нажали «Готово» или
// «Отложить» — здесь, в уведомлении или на другом своём устройстве
export function ReminderNotice() {
  const due = useReminders()
  const { navigate } = useNav()
  const { height, fontScale } = useWindowDimensions()
  const many = height / fontScale < LOW ? 1 : MANY
  if (due.length === 0) return null
  return (
    <Notice tone="accent" testID="reminders">
      {due.slice(0, many).map((reminder) => (
        <Line key={reminder.id + ':' + reminder.msg} reminder={reminder} onOpen={() => navigate('Chat', { id: reminder.id, pos: reminder.pos, asked: Date.now() })} />
      ))}
      {due.length > many && (
        <Text size="s" tone="muted" testID="reminders-more">
          {t('И ещё {count}', { count: due.length - many })}
        </Text>
      )}
    </Notice>
  )
}

function Line({ reminder, onOpen }: { reminder: DueReminder; onOpen: () => void }) {
  const { busy, error, run } = useAction()
  const { fontScale } = useWindowDimensions()
  const [snoozing, setSnoozing] = useState(false)
  return (
    <View testID="reminder">
      <View style={s.line}>
        <Pressable accessibilityRole="button" accessibilityHint={t('Показать в «Сохранённых»')} testID="reminder-open" onPress={onOpen} style={[s.text, { minWidth: LEAST * fontScale }]}>
          <Text weight="medium" numberOfLines={1} testID="reminder-text">
            <EmojiText text={reminder.text} />
          </Text>
          <Text size="xs" tone="muted">
            {(reminder.missed ? t('пропущено: ') : '') + formatMoment(reminder.at)}
          </Text>
        </Pressable>
        <View style={s.actions}>
          <AttachmentAction disabled={busy} testID="reminder-done" onPress={() => run(() => finishReminder(reminder.id, reminder.pos))}>
            {t('Готово')}
          </AttachmentAction>
          <AttachmentAction disabled={busy} testID="reminder-snooze" onPress={() => setSnoozing(true)}>
            {t('Отложить')}
          </AttachmentAction>
        </View>
      </View>
      {error !== null && <ErrorText>{error}</ErrorText>}
      {snoozing && <SnoozeSheet onPick={(until) => run(() => snoozeReminder(reminder.id, reminder.pos, until))} onClose={() => setSnoozing(false)} />}
    </View>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 6 },
  text: { flex: 1 },
  actions: { flexDirection: 'row', columnGap: 16 }
})
