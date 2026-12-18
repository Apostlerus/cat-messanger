import { chatTitle, eraseGroup, membersOf, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText } from '@/shared/ui'

interface Props {
  chat: ChatInfo
  // «Отмена»: вернуться к сведениям о группе или закрыть окно, если спросили сразу
  onBack: () => void
  onClose: () => void
}

// Удалить группу, в которой нас больше нет: вопрос «точно?»
export function EraseDialog({ chat, onBack, onClose }: Props) {
  const { busy, error, run } = useAction()
  const others = membersOf(chat).some(({ me }) => !me)

  return (
    <Dialog title="Удалить группу?" onClose={onClose}>
      <p data-testid="group-erase-question">
        Группа «{chatTitle(chat)}» исчезнет со всех ваших устройств вместе с перепиской, картинками и файлами. Отменить это будет
        нельзя.{others && ' У остальных участников всё останется.'}
      </p>
      {error !== null && <ErrorText data-testid="group-erase-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" data-testid="group-erase-cancel" onClick={onBack}>
          Отмена
        </Button>
        <Button variant="danger" data-testid="group-erase-confirm" disabled={busy} onClick={() => run(() => eraseGroup(chat.id), onClose)}>
          Удалить
        </Button>
      </DialogActions>
    </Dialog>
  )
}
