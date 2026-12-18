import { type Card } from '@/entities/message'
import { type SecretGate } from '../model/useSecretGate'
import { RemindNote } from './RemindNote'
import { SecretNote } from './SecretNote'
import { TodoNote } from './TodoNote'

interface Props {
  chatId: string
  // Место сообщения в ленте
  pos: number
  card: Card
  canWrite: boolean
  gate: SecretGate
  // Открыть окошко правки
  onEdit: () => void
}

// Карточка чата «Сохранённые» в пузыре сообщения
export function SavedCard({ chatId, pos, card, canWrite, gate, onEdit }: Props) {
  const edit = canWrite ? onEdit : undefined
  if (card.kind === 'todo') return <TodoNote chatId={chatId} pos={pos} card={card} onEdit={edit} />
  if (card.kind === 'remind') return <RemindNote chatId={chatId} pos={pos} card={card} onEdit={edit} />
  return <SecretNote chatId={chatId} pos={pos} card={card} gate={gate} onEdit={edit} />
}
