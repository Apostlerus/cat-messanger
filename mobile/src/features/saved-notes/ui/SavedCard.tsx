import { type SecretGate } from '@/features/saved-notes'
import { type Card } from '@/entities/message'
import { RemindNote } from './RemindNote'
import { SecretNote } from './SecretNote'
import { TodoNote } from './TodoNote'

interface Props {
  chatId: string
  // Место сообщения в ленте
  pos: number
  card: Card
  // Спросить код-пароль, если пароли закрыты
  ensure: SecretGate['ensure']
  // Открыть экран правки. Нет — в чат сейчас не записать, и отметки не ставятся
  onEdit?: () => void
  onLongPress: () => void
}

// Карточка чата «Сохранённые» в пузыре сообщения
export function SavedCard({ card, ensure, ...rest }: Props) {
  if (card.kind === 'todo') return <TodoNote card={card} {...rest} />
  if (card.kind === 'remind') return <RemindNote card={card} {...rest} />
  return <SecretNote card={card} ensure={ensure} {...rest} />
}
