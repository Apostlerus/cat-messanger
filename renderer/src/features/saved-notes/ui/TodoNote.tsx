import { tickItem, type TodoCard } from '@/entities/message'
import { EmojiText } from '@/shared/emoji'
import { useAction } from '@/shared/lib'
import { AttachmentAction, CheckLine, Text } from '@/shared/ui'
import s from './SavedCard.module.css'

interface Props {
  chatId: string
  pos: number
  card: TodoCard
  // Нет — в чат сейчас не записать, и отметки не ставятся
  onEdit?: () => void
}

// Список дел: отметки ставятся прямо здесь и доходят до всех своих устройств
export function TodoNote({ chatId, pos, card, onEdit }: Props) {
  const { error, run } = useAction()
  const done = card.items.filter((item) => item.done).length
  return (
    <div className={s.todo} data-testid="card-todo" data-done={done} data-total={card.items.length}>
      <Text as="div" weight="bold" className={s.title} data-testid="card-title">
        <EmojiText text={card.title === '' ? 'Список дел' : card.title} />
      </Text>
      {card.items.map((item) => (
        <CheckLine
          key={item.id}
          checked={item.done}
          disabled={onEdit === undefined}
          data-testid="todo-item"
          data-item={item.id}
          onChange={(on) => run(() => tickItem(chatId, pos, item.id, on))}
        >
          <EmojiText text={item.text} />
        </CheckLine>
      ))}
      <div className={s.foot}>
        <span className={s.count} data-testid="todo-count">
          {done === card.items.length ? 'Всё сделано' : 'Сделано ' + done + ' из ' + card.items.length}
        </span>
        {onEdit !== undefined && (
          <AttachmentAction data-testid="card-edit" onClick={onEdit}>
            Изменить
          </AttachmentAction>
        )}
      </div>
      {error !== null && (
        <Text as="div" tone="danger" size="s" data-testid="card-error">
          {error}
        </Text>
      )}
    </div>
  )
}
