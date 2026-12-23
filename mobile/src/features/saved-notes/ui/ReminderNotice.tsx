import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useReminders } from '@/features/saved-notes'
import { finishReminder, snoozeReminder, type DueReminder } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatMoment, useAction } from '@/shared/lib'
import { useNav } from '~/shared/nav'
import { AttachmentAction, ErrorText, Notice, Text } from '~/shared/ui'
import { SnoozeSheet } from './SnoozeSheet'

// Больше напоминаний разом полоса не показывает: переписку под ней должно быть видно
const MANY = 3

// Сработавшие напоминания: полоса под заголовком списка чатов и открытого чата. Стоит, пока не нажали «Готово» или
// «Отложить» — здесь, в уведомлении или на другом своём устройстве
export function ReminderNotice() {
  const due = useReminders()
  const { navigate } = useNav()
  if (due.length === 0) return null
  return (
    <Notice tone="accent" testID="reminders">
      {due.slice(0, MANY).map((reminder) => (
        <Line key={reminder.id + ':' + reminder.msg} reminder={reminder} onOpen={() => navigate('Chat', { id: reminder.id, pos: reminder.pos, asked: Date.now() })} />
      ))}
      {due.length > MANY && (
        <Text size="s" tone="muted" testID="reminders-more">
          {t('И ещё {count}', { count: due.length - MANY })}
        </Text>
      )}
    </Notice>
  )
}

function Line({ reminder, onOpen }: { reminder: DueReminder; onOpen: () => void }) {
  const { busy, error, run } = useAction()
  const [snoozing, setSnoozing] = useState(false)
  return (
    <View testID="reminder">
      <View style={s.line}>
        <Pressable accessibilityRole="button" accessibilityHint={t('Показать в «Сохранённых»')} testID="reminder-open" onPress={onOpen} style={s.text}>
          <Text weight="medium" numberOfLines={1} testID="reminder-text">
            {reminder.text}
          </Text>
          <Text size="xs" tone="muted">
            {(reminder.missed ? t('пропущено: ') : '') + formatMoment(reminder.at)}
          </Text>
        </Pressable>
        <AttachmentAction disabled={busy} testID="reminder-done" onPress={() => run(() => finishReminder(reminder.id, reminder.pos))}>
          {t('Готово')}
        </AttachmentAction>
        <AttachmentAction disabled={busy} testID="reminder-snooze" onPress={() => setSnoozing(true)}>
          {t('Отложить')}
        </AttachmentAction>
      </View>
      {error !== null && <ErrorText>{error}</ErrorText>}
      {snoozing && <SnoozeSheet onPick={(until) => run(() => snoozeReminder(reminder.id, reminder.pos, until))} onClose={() => setSnoozing(false)} />}
    </View>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  text: { flex: 1 }
})
