import { personName, PersonAvatar, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, CheckItem, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'
import { ROOM_STATES, roomHint } from '../lib/people'
import { useRoomPeople } from '../model/useRoomPeople'
import s from './RoomCallDialog.module.css'

interface Props {
  // Группа, из которой звонят
  chat: ChatInfo
  // Адреса тех, кто уже в звонке или кого сейчас зовут. Пусто — звонок только начинают
  present: string[]
  // Звонок уже идёт: в него зовут ещё
  adding: boolean
  onCall: (people: string[]) => Promise<void>
  onClose: () => void
}

// Кого позвать в звонок из группы. Отмеченным звонит, остальные видят в группе, что звонок идёт, и могут войти сами
export function RoomCallDialog({ chat, present, adding, onCall, onClose }: Props) {
  const { people, stateOf, chosen, toggle, full } = useRoomPeople(chat, present)
  const { busy, error, run } = useAction()

  // Отказ нового звонка видно на плашке, ждать здесь нечего. Добавление ждём: звонок уже на экране
  const submit = () => {
    if (adding) return run(() => onCall(chosen), onClose)
    onCall(chosen)
    onClose()
  }

  return (
    <Dialog title={adding ? t('Позвать в звонок') : t('Звонок в группе')} onClose={onClose}>
      <Text tone="muted" data-testid="room-hint">
        {roomHint(people.length === 0)}
      </Text>
      <div className={s.list}>
        {people.map((person) => {
          const state = stateOf(person.address)
          const checked = chosen.includes(person.address)
          return (
            <CheckItem
              key={person.address}
              data-testid="room-person"
              data-address={person.address}
              data-state={state}
              leading={<PersonAvatar person={person} size={36} />}
              label={personName(person)}
              hint={ROOM_STATES[state]}
              checked={checked}
              disabled={state === 'outdated' || (!checked && full)}
              onChange={(on) => toggle(person.address, on)}
            />
          )
        })}
      </div>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {full && people.length > chosen.length && (
          <Text as="span" tone="muted" data-testid="room-full">
            {t('Больше мест нет')}
          </Text>
        )}
        <Button data-testid="room-submit" disabled={busy || chosen.length === 0} onClick={submit}>
          {(adding ? t('Позвать') : t('Позвонить')) + (chosen.length > 0 ? ' (' + chosen.length + ')' : '')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
