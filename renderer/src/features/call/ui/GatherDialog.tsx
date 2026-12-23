import { PeoplePicker, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'
import { GATHER_STATES, MAX_PEOPLE, NOBODY_TO_GATHER } from '../lib/people'
import { useGather } from '../model/useGather'

interface Props {
  chats: ChatInfo[]
  // Чаты тех, кто уже в звонке или кого сейчас зовут. Пусто — звонок только собирают
  present: string[]
  // Звонок уже идёт: в него добавляют
  adding: boolean
  onGather: (chatIds: string[]) => Promise<void>
  onClose: () => void
}

// Кого позвать в групповой звонок: люди из своих чатов. С групповой перепиской он не связан, его собирают каждый раз
export function GatherDialog({ chats, present, adding, onGather, onClose }: Props) {
  const { reach, people, chosen, choose, full } = useGather(chats, present)
  const { busy, error, run } = useAction()

  // Свой отказ новый звонок показывает на плашке, поэтому ждать здесь нечего. Добавление ждём: звонок уже на экране
  const submit = () => {
    if (adding) return run(() => onGather(chosen), onClose)
    onGather(chosen)
    onClose()
  }

  return (
    <Dialog title={adding ? t('Добавить в звонок') : t('Групповой звонок')} onClose={onClose}>
      <Text tone="muted" data-testid="gather-hint">
        {people.length === 0 && reach !== null
          ? NOBODY_TO_GATHER
          : t('До {maxPeople} человек вместе с вами. Камеру и показ экрана видят все: крупно — тот, кто говорит. Звонок держится на вашем компьютере: выйдете вы — он закончится у всех.', { maxPeople: MAX_PEOPLE })}
      </Text>
      <PeoplePicker
        data-testid="gather-person"
        chats={chats}
        people={people}
        reach={reach ?? new Map()}
        states={GATHER_STATES}
        picked={chosen}
        full={full}
        onChange={choose}
      />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {full && (
          <Text as="span" tone="muted" data-testid="gather-full">
            {t('Больше мест нет')}
          </Text>
        )}
        <Button data-testid="gather-submit" disabled={busy || chosen.length === 0} onClick={submit}>
          {(adding ? t('Добавить') : t('Позвонить')) + (chosen.length > 0 ? ' (' + chosen.length + ')' : '')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
