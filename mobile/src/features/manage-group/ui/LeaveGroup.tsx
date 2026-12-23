import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { leaveGroup, membersOf, personOf, stayInGroup, type ChatInfo } from '@/entities/chat'
import { LEAVING_TEXT, leavePlan } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, MenuRow, Row, Sheet, Text } from '~/shared/ui'

interface QuestionProps {
  chat: ChatInfo
  // Вышли
  onLeft: () => void
  // Передумали — или выйти сразу нельзя: ждём, кому передать группу
  onCancel: () => void
}

// Вопрос «Выйти из группы?» с ответами. Стоит в панели: в сведениях о группе и в меню чата в списке.
// Выход уже ждёт, кому передать группу, — вместо вопроса «Не выходить»
export function LeaveQuestion({ chat, onLeft, onCancel }: QuestionProps) {
  const { busy, error, run } = useAction()
  const group = chat.group!
  if (group.leaving) return <Leaving id={chat.id} />
  const plan = leavePlan({ leading: group.leading, alone: membersOf(chat).length === 1, successor: personOf(group.people, group.successor) })
  return (
    <>
      <Text style={s.words} testID="group-leave-question">
        {plan.question}
      </Text>
      <Row>
        <Button variant="danger" testID="group-leave-confirm" disabled={busy} onPress={() => run(() => leaveGroup(chat.id, plan.heir), plan.waits ? onCancel : onLeft)}>
          {t('Выйти')}
        </Button>
        <Button variant="soft" disabled={busy} onPress={onCancel}>
          {t('Отмена')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="group-leave-error">{error}</ErrorText>}
    </>
  )
}

// Передать группу пока некому: выход ждёт, и его можно отменить
function Leaving({ id }: { id: string }) {
  const { busy, error, run } = useAction()
  return (
    <View testID="group-leaving" style={s.leaving}>
      <Text tone="warning">{LEAVING_TEXT}</Text>
      <Row>
        <Button variant="soft" testID="group-stay" disabled={busy} onPress={() => run(() => stayInGroup(id))}>
          {t('Не выходить')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="group-leave-error">{error}</ErrorText>}
    </View>
  )
}

// Выйти из группы: строка и вопрос «точно?»
export function LeaveGroup({ chat, onLeft }: { chat: ChatInfo; onLeft: () => void }) {
  const [asking, setAsking] = useState(false)
  if (chat.group!.leaving) return <Leaving id={chat.id} />
  return (
    <>
      <MenuRow icon="Leave" tone="danger" label={t('Выйти из группы')} testID="group-leave" onPress={() => setAsking(true)} />
      {asking && (
        <Sheet title={t('Выйти из группы')} onClose={() => setAsking(false)} testID="leave-sheet">
          <LeaveQuestion chat={chat} onLeft={onLeft} onCancel={() => setAsking(false)} />
        </Sheet>
      )}
    </>
  )
}

const s = StyleSheet.create({
  words: { marginVertical: 6 },
  leaving: { gap: 4, marginVertical: 8 }
})
