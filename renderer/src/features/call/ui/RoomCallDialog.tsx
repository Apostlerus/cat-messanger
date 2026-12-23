import { useCallback, useEffect, useState } from 'react'
import { fetchRoomReach } from '@/entities/call'
import { membersOf, personName, PersonAvatar, useReach, type ChatInfo, type ReachState } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, CheckItem, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'
import s from './RoomCallDialog.module.css'

// Сколько человек в звонке вместе с тем, кто его держит. Следит за этим ядро (core/group.js), здесь — подсказка
const MAX_PEOPLE = 10

const STATES: Record<ReachState, string> = {
  online: t('на связи'),
  offline: t('не в сети: увидит звонок, если появится, пока он идёт'),
  outdated: t('нужна новая версия Kot: звонков из группы эта не умеет')
}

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

// Кого позвать в звонок из группы. Отмеченным звонит, остальные видят в группе, что звонок идёт, и могут войти сами.
// Сразу отмечены первые, кто на связи, сколько поместится
export function RoomCallDialog({ chat, present, adding, onCall, onClose }: Props) {
  const fetch = useCallback(async () => (await fetchRoomReach(chat.id)).map(({ address, state }) => ({ chatId: address, state })), [chat.id])
  const reach = useReach(fetch)
  const [picked, setPicked] = useState<string[] | null>(null)
  const { busy, error, run } = useAction()

  const people = membersOf(chat).filter(({ me, address }) => !me && !present.includes(address))
  const stateOf = (address: string) => reach?.get(address) ?? 'offline'
  const room = MAX_PEOPLE - 1 - present.length
  // Пока окно открыто, человек мог обновиться или выйти из сети: считаем только тех, кого позвать можно
  const chosen = (picked ?? []).filter((address) => people.some((one) => one.address === address) && stateOf(address) !== 'outdated')
  const left = room - chosen.length

  // Кого отметить сразу: сначала тех, кто на связи, потом остальных, пока есть места
  useEffect(() => {
    if (reach === null || picked !== null) return
    const order = (state: ReachState) => (state === 'online' ? 0 : 1)
    const ready = people.filter(({ address }) => stateOf(address) !== 'outdated')
    ready.sort((x, y) => order(stateOf(x.address)) - order(stateOf(y.address)))
    setPicked(ready.slice(0, Math.max(0, room)).map(({ address }) => address))
  })

  // Отказ нового звонка видно на плашке, ждать здесь нечего. Добавление ждём: звонок уже на экране
  const submit = () => {
    if (adding) return run(() => onCall(chosen), onClose)
    onCall(chosen)
    onClose()
  }
  const toggle = (address: string, on: boolean) => setPicked(on ? [...chosen, address] : chosen.filter((one) => one !== address))

  return (
    <Dialog title={adding ? t('Позвать в звонок') : t('Звонок в группе')} onClose={onClose}>
      <Text tone="muted" data-testid="room-hint">
        {people.length === 0
          ? t('Звать некого: все участники группы уже в звонке.')
          : t('До {maxPeople} человек вместе с вами, с камерами и показом экрана. Отмеченным позвоним, остальные увидят в группе, что идёт звонок, и смогут войти сами.', { maxPeople: MAX_PEOPLE })}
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
              hint={STATES[state]}
              checked={checked}
              disabled={state === 'outdated' || (!checked && left <= 0)}
              onChange={(on) => toggle(person.address, on)}
            />
          )
        })}
      </div>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {left <= 0 && people.length > chosen.length && (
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
