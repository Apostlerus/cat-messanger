import { useState } from 'react'
import { finishReminder, snoozeReminder, type RemindCard } from '@/entities/message'
import { EmojiText } from '@/shared/emoji'
import { formatMoment, useAction } from '@/shared/lib'
import { Attachment, AttachmentAction, BellIcon, BubbleText, CheckIcon, Text } from '@/shared/ui'
import { REPEATS } from '../config/texts'
import { useReached } from '../model/useReached'
import { SnoozeMenu } from './SnoozeMenu'
import s from './SavedCard.module.css'

interface Props {
  chatId: string
  pos: number
  card: RemindCard
  onEdit?: () => void
}

// Напоминание: когда, повторяется ли, о чём. «Готово» и «Отложить» действуют на всех своих устройствах
export function RemindNote({ chatId, pos, card, onEdit }: Props) {
  const { busy, error, run } = useAction()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const reached = useReached(card.at)
  const finished = card.done !== null
  const due = !finished && reached
  const repeat = REPEATS.find(({ id }) => id === card.repeat)?.text ?? ''
  const notes = [!finished && card.at !== card.plan ? 'отложено' : '', repeat].filter((part) => part !== '')
  const title = finished ? 'Выполнено' : due ? 'Пора: ' + formatMoment(card.at) : formatMoment(card.at)
  return (
    <div data-testid="card-remind" data-state={finished ? 'done' : due ? 'due' : 'waiting'} data-at={card.at} data-repeat={card.repeat}>
      <Attachment
        icon={finished ? <CheckIcon size={24} /> : <BellIcon />}
        iconLabel={finished ? 'Выполнено' : 'Напоминание'}
        title={due ? <Text as="span" tone="warning">{title}</Text> : title}
        meta={card.done !== null ? formatMoment(card.done) : notes.length === 0 ? 'один раз' : notes.join(', ')}
        actions={
          onEdit === undefined ? undefined : (
            <>
              {!finished && (
                <AttachmentAction disabled={busy} data-testid="remind-done" onClick={() => run(() => finishReminder(chatId, pos))}>
                  Готово
                </AttachmentAction>
              )}
              {due && (
                <AttachmentAction
                  disabled={busy}
                  data-testid="remind-snooze"
                  onClick={(evt) => {
                    const box = evt.currentTarget.getBoundingClientRect()
                    setMenu({ x: box.left, y: box.bottom })
                  }}
                >
                  Отложить
                </AttachmentAction>
              )}
              <AttachmentAction data-testid="card-edit" onClick={onEdit}>
                Изменить
              </AttachmentAction>
            </>
          )
        }
      />
      <BubbleText className={finished ? s.done : undefined} data-testid="card-text">
        <EmojiText text={card.text} />
      </BubbleText>
      {error !== null && (
        <Text as="div" tone="danger" size="s" data-testid="card-error">
          {error}
        </Text>
      )}
      {menu !== null && <SnoozeMenu x={menu.x} y={menu.y} onPick={(until) => run(() => snoozeReminder(chatId, pos, until))} onClose={() => setMenu(null)} />}
    </div>
  )
}
