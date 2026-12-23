import { ROOM_STATES, roomHint, useRoomPeople } from '@/features/call'
import { personName, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { PersonAvatar } from '~/entities/chat'
import { Button, CheckRow, ErrorText, Sheet, Text } from '~/shared/ui'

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
export function RoomCallSheet({ chat, present, adding, onCall, onClose }: Props) {
  const { people, stateOf, chosen, toggle, full } = useRoomPeople(chat, present)
  const { busy, error, run } = useAction()
  // Отказ нового звонка видно на его экране, ждать здесь нечего. Добавление ждём: звонок уже идёт
  const submit = () => {
    if (adding) return void run(() => onCall(chosen), onClose)
    void onCall(chosen).catch(() => {})
    onClose()
  }
  return (
    <Sheet
      title={adding ? t('Позвать в звонок') : t('Звонок в группе')}
      testID="room-sheet"
      onClose={onClose}
      footer={
        <>
          {full && people.length > chosen.length && <Text tone="muted">{t('Больше мест нет')}</Text>}
          {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
          <Button block testID="room-submit" disabled={busy || chosen.length === 0} onPress={submit}>
            {(adding ? t('Позвать') : t('Позвонить')) + (chosen.length > 0 ? ' (' + chosen.length + ')' : '')}
          </Button>
        </>
      }
    >
      <Text size="s" tone="muted">
        {roomHint(people.length === 0)}
      </Text>
      {people.map((person) => {
        const state = stateOf(person.address)
        const checked = chosen.includes(person.address)
        return (
          <CheckRow
            key={person.address}
            testID="room-person"
            leading={<PersonAvatar person={person} size={40} />}
            label={personName(person)}
            hint={ROOM_STATES[state]}
            checked={checked}
            disabled={state === 'outdated' || (!checked && full)}
            onChange={(on) => toggle(person.address, on)}
          />
        )
      })}
    </Sheet>
  )
}
