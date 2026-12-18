import { type Card, type CardDraft } from '@/entities/message'
import { Dialog } from '@/shared/ui'
import { RemindForm } from './RemindForm'
import { SecretForm } from './SecretForm'
import { TodoForm } from './TodoForm'

// Что правят: вид и карточка, а у пароля — ещё сам пароль и заметка. card: null — заводят новую
export type CardEdit =
  | { kind: 'todo'; card: Extract<Card, { kind: 'todo' }> | null }
  | { kind: 'remind'; card: Extract<Card, { kind: 'remind' }> | null }
  | { kind: 'secret'; card: Extract<Card, { kind: 'secret' }> | null; secret: { password: string; note: string } | null }

interface Props {
  edit: CardEdit
  // Записать карточку. Отказ остаётся в окошке, и набранное не пропадает
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

const TITLES: Record<Card['kind'], [string, string]> = {
  todo: ['Новый список дел', 'Список дел'],
  remind: ['Новое напоминание', 'Напоминание'],
  secret: ['Новый пароль', 'Пароль']
}

// Окошко, в котором заводят и правят список дел, напоминание или пароль
export function CardDialog({ edit, onSave, onClose }: Props) {
  return (
    <Dialog title={TITLES[edit.kind][edit.card === null ? 0 : 1]} onClose={onClose}>
      {edit.kind === 'todo' && <TodoForm card={edit.card} onSave={onSave} onClose={onClose} />}
      {edit.kind === 'remind' && <RemindForm card={edit.card} onSave={onSave} onClose={onClose} />}
      {edit.kind === 'secret' && <SecretForm card={edit.card} secret={edit.secret} onSave={onSave} onClose={onClose} />}
    </Dialog>
  )
}
