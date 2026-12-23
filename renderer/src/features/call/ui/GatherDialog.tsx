import { useState } from 'react'
import { fetchReach, type Reach } from '@/entities/call'
import { PeoplePicker, useReach, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'

// Сколько человек в групповом звонке вместе с организатором. Следит за этим ядро (core/group.js), здесь — подсказка
const MAX_PEOPLE = 10

const STATES: Record<Reach['state'], string> = {
  online: t('на связи'),
  offline: t('не в сети'),
  outdated: t('нужна новая версия Kot: групповых звонков эта не умеет')
}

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
    <Dialog title={adding ? t('Добавить в звонок') : t('Групповой звонок')} onClose={onClose}>
      <Text tone="muted" data-testid="gather-hint">
        {people.length === 0 && reach !== null
          ? t('Звать пока некого. Позвать можно тех, с кем у вас есть чат и кто в него уже вошёл.')
          : t('До {maxPeople} человек вместе с вами. Камеру и показ экрана видят все: крупно — тот, кто говорит. Звонок держится на вашем компьютере: выйдете вы — он закончится у всех.', { maxPeople: MAX_PEOPLE })}
      </Text>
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
