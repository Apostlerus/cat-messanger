import { type CardEdit } from '@/features/saved-notes'
import { type Card, type CardDraft } from '@/entities/message'
import { t } from '@/shared/lang'
import { Cover } from './Cover'
import { RemindForm } from './RemindForm'
import { SecretForm } from './SecretForm'
import { TodoForm } from './TodoForm'

interface Props {
  edit: CardEdit
  // Поверх спрашивают код-пароль
  covered: boolean
  // Записать карточку. Отказ остаётся на экране, и набранное не пропадает
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

const TITLES: Record<Card['kind'], [string, string]> = {
  todo: [t('Новый список дел'), t('Список дел')],
  remind: [t('Новое напоминание'), t('Напоминание')],
  secret: [t('Новый пароль'), t('Пароль')]
}

// Экран, в котором заводят и правят список дел, напоминание или пароль
export function CardScreen({ edit, covered, onSave, onClose }: Props) {
  return (
    <Cover title={TITLES[edit.kind][edit.card === null ? 0 : 1]} covered={covered} onClose={onClose} testID="card-form">
      {edit.kind === 'todo' && <TodoForm card={edit.card} onSave={onSave} onClose={onClose} />}
      {edit.kind === 'remind' && <RemindForm card={edit.card} onSave={onSave} onClose={onClose} />}
      {edit.kind === 'secret' && <SecretForm card={edit.card} secret={edit.secret} onSave={onSave} onClose={onClose} />}
    </Cover>
  )
}
