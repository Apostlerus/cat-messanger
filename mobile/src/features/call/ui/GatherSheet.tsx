import { GATHER_STATES, MAX_PEOPLE, NOBODY_TO_GATHER, useGather } from '@/features/call'
import { chatTitle, twinFinder, type ChatInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { shortAddress, useAction } from '@/shared/lib'
import { ChatAvatar } from '~/entities/chat'
import { Button, CheckRow, ErrorText, Sheet, Text } from '~/shared/ui'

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
export function GatherSheet({ chats, present, adding, onGather, onClose }: Props) {
  const { reach, people, chosen, choose, full } = useGather(chats, present)
  const { busy, error, run } = useAction()
  const twin = twinFinder(chats)
  // Отказ нового звонка видно на его экране, ждать здесь нечего. Добавление ждём: звонок уже идёт
  const submit = () => {
    if (adding) return void run(() => onGather(chosen), onClose)
    void onGather(chosen).catch(() => {})
    onClose()
  }
  return (
    <Sheet
      title={adding ? t('Добавить в звонок') : t('Групповой звонок')}
      testID="gather-sheet"
      onClose={onClose}
      footer={
        <>
          {full && <Text tone="muted">{t('Больше мест нет')}</Text>}
          {error !== null && <ErrorText testID="dialog-error">{error}</ErrorText>}
          <Button block testID="gather-submit" disabled={busy || chosen.length === 0} onPress={submit}>
            {(adding ? t('Добавить') : t('Позвонить')) + (chosen.length > 0 ? ' (' + chosen.length + ')' : '')}
          </Button>
        </>
      }
    >
      <Text size="s" tone="muted">
        {people.length === 0 && reach !== null
          ? NOBODY_TO_GATHER
          : t('До {maxPeople} человек вместе с вами. Крупно видно того, кто говорит. Звонок держится на вашем телефоне: выйдете вы — он закончится у всех. Держать его лучше на компьютере: голоса и видео всех участников идут через вас.', { maxPeople: MAX_PEOPLE })}
      </Text>
      {people.map((chat) => {
        const state = reach?.get(chat.id) ?? 'offline'
        const checked = chosen.includes(chat.id)
        return (
          <CheckRow
            key={chat.id}
            testID="gather-person"
            leading={<ChatAvatar chat={chat} size={40} />}
            label={chatTitle(chat)}
            hint={(twin(chat) && chat.peer !== null ? shortAddress(chat.peer) + ' · ' : '') + GATHER_STATES[state]}
            checked={checked}
            disabled={state === 'outdated' || (!checked && full)}
            onChange={(on) => choose(on ? [...chosen, chat.id] : chosen.filter((id) => id !== chat.id))}
          />
        )
      })}
    </Sheet>
  )
}
