import { type Card, type CardDraft } from '@/entities/message'
import { t } from '@/shared/lang'
import { Dialog } from '@/shared/ui'
import { type CardEdit } from '../model/useCardEditor'
import { RemindForm } from './RemindForm'
import { SecretForm } from './SecretForm'
import { TodoForm } from './TodoForm'

interface Props {
  edit: CardEdit
  // Записать карточку. Отказ остаётся в окошке, и набранное не пропадает
  onSave: (draft: CardDraft) => Promise<unknown>
  onClose: () => void
}

const TITLES: Record<Card['kind'], [string, string]> = {
  todo: [t('Новый список дел'), t('Список дел')],
  remind: [t('Новое напоминание'), t('Напоминание')],
  secret: [t('Новый пароль'), t('Пароль')]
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
