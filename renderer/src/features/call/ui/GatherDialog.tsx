import { useState } from 'react'
import { fetchReach, type Reach } from '@/entities/call'
import { PeoplePicker, useReach, type ChatInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'

// Сколько человек в групповом звонке вместе с организатором. Следит за этим ядро (core/group.js), здесь — подсказка
const MAX_PEOPLE = 10

const STATES: Record<Reach['state'], string> = {
  online: 'на связи',
  offline: 'не в сети',
  outdated: 'нужна новая версия Kot: групповых звонков эта не умеет'
}

interface Props {
  chats: ChatInfo[]
  // Чаты тех, кто уже в звонке или кого сейчас зовут. Пусто — звонок только собирают
  present: string[]
  // Звонок уже идёт: в него добавляют
  adding: boolean
  // Разговор идёт с видео, а в групповом его пока нет
  losesVideo: boolean
  onGather: (chatIds: string[]) => Promise<void>
  onClose: () => void
}

// Кого позвать в групповой звонок: люди из своих чатов. С групповой перепиской он не связан, его собирают каждый раз
export function GatherDialog({ chats, present, adding, losesVideo, onGather, onClose }: Props) {
  const reach = useReach(fetchReach)
  const [picked, setPicked] = useState<string[]>([])
  const { busy, error, run } = useAction()

  const people = reach === null ? [] : chats.filter(({ id }) => reach.has(id) && !present.includes(id))
  // Пока окно открыто, человек мог обновиться или выйти из сети: считаем только тех, кого позвать можно
  const chosen = picked.filter((id) => people.some((chat) => chat.id === id && reach?.get(id) !== 'outdated'))
  const left = MAX_PEOPLE - 1 - present.length - chosen.length

  // Свой отказ новый звонок показывает на плашке, поэтому ждать здесь нечего. Добавление ждём: звонок уже на экране
  const submit = () => {
    if (adding) return run(() => onGather(chosen), onClose)
    onGather(chosen)
    onClose()
  }

  return (
    <Dialog title={adding ? 'Добавить в звонок' : 'Групповой звонок'} onClose={onClose}>
      <Text tone="muted" data-testid="gather-hint">
        {people.length === 0 && reach !== null
          ? 'Звать пока некого. Позвать можно тех, с кем у вас есть чат и кто в него уже вошёл.'
          : 'До ' + MAX_PEOPLE + ' человек вместе с вами, пока только голосом. Звонок держится на вашем компьютере: выйдете вы — он закончится у всех.'}
      </Text>
      {losesVideo && (
        <Text tone="warning" data-testid="gather-video">
          Камеры выключатся: видео в групповом звонке пока нет.
        </Text>
      )}
      <PeoplePicker
        data-testid="gather-person"
        chats={chats}
        people={people}
        reach={reach ?? new Map()}
        states={STATES}
        picked={chosen}
        full={left <= 0}
        onChange={setPicked}
      />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {left <= 0 && (
          <Text as="span" tone="muted" data-testid="gather-full">
            Больше мест нет
          </Text>
        )}
        <Button data-testid="gather-submit" disabled={busy || chosen.length === 0} onClick={submit}>
          {(adding ? 'Добавить' : 'Позвонить') + (chosen.length > 0 ? ' (' + chosen.length + ')' : '')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
