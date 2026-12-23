import { useState } from 'react'
import { finishReminder, snoozeReminder, type DueReminder } from '@/entities/message'
import { EmojiText } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { formatMoment, useAction } from '@/shared/lib'
import { Button, Clickable, ErrorText, Notice, Row, Text } from '@/shared/ui'
import { SnoozeMenu } from './SnoozeMenu'
import s from './ReminderNotice.module.css'

// Больше напоминаний разом полоса не показывает: переписку под ней должно быть видно
const MANY = 3

interface Props {
  due: DueReminder[]
  // Показать напоминание в чате «Сохранённые»
  onOpen: (reminder: DueReminder) => void
}

// Сработавшие напоминания: полоса вверху окна, какой бы чат ни был открыт. Стоит, пока не нажали «Готово» или
// «Отложить» — здесь, в уведомлении Windows или на другом своём устройстве
export function ReminderNotice({ due, onOpen }: Props) {
  if (due.length === 0) return null
  return (
    <Notice as="section" tone="warning" className={s.root} data-testid="reminders" data-count={due.length}>
      {due.slice(0, MANY).map((reminder) => (
        <Line key={reminder.id + ':' + reminder.msg} reminder={reminder} onOpen={() => onOpen(reminder)} />
      ))}
      {due.length > MANY && (
        <Text tone="muted" data-testid="reminders-more">
          {t('И ещё {count}', { count: due.length - MANY })}
        </Text>
      )}
    </Notice>
  )
}

function Line({ reminder, onOpen }: { reminder: DueReminder; onOpen: () => void }) {
  const { busy, error, run } = useAction()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  return (
    <div data-testid="reminder" data-missed={reminder.missed}>
      <Row className={s.line}>
        <Clickable className={s.text} title={t('Показать в «Сохранённых»')} data-testid="reminder-open" onClick={onOpen}>
          <Text as="span" weight="medium" truncate data-testid="reminder-text">
            <EmojiText text={reminder.text} />
          </Text>
          <Text as="span" tone="muted" size="s">
            {(reminder.missed ? t('пропущено: ') : '') + formatMoment(reminder.at)}
          </Text>
        </Clickable>
        <Button size="s" disabled={busy} data-testid="reminder-done" onClick={() => run(() => finishReminder(reminder.id, reminder.pos))}>
          {t('Готово')}
        </Button>
        <Button
          size="s"
          variant="soft"
          disabled={busy}
          data-testid="reminder-snooze"
          onClick={(evt) => {
            const box = evt.currentTarget.getBoundingClientRect()
            setMenu({ x: box.left, y: box.bottom })
          }}
        >
          {t('Отложить')}
        </Button>
      </Row>
      {error !== null && <ErrorText>{error}</ErrorText>}
      {menu !== null && (
        <SnoozeMenu x={menu.x} y={menu.y} onPick={(until) => run(() => snoozeReminder(reminder.id, reminder.pos, until))} onClose={() => setMenu(null)} />
      )}
    </div>
  )
}
