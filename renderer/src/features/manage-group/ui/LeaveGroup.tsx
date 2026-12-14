import { useState } from 'react'
import { leaveGroup } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '@/shared/ui'
import s from './LeaveGroup.module.css'

interface Props {
  id: string
  // Ведём ли группу мы: тогда сначала её надо передать
  leading: boolean
  // Кроме нас в группе никого
  alone: boolean
  onLeft: () => void
}

// Выйти из группы: кнопка и вопрос «точно?»
export function LeaveGroup({ id, leading, alone, onLeft }: Props) {
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run } = useAction()

  if (leading && !alone) {
    return (
      <Text tone="muted" className={s.root} data-testid="group-leave-hint">
        Группу ведёте вы. Чтобы выйти, сначала передайте её: нажмите на участника и выберите «Передать группу».
      </Text>
    )
  }
  return (
    <section className={s.root}>
      {!confirm ? (
        <Button variant="dangerOutline" size="s" data-testid="group-leave" onClick={() => setConfirm(true)}>
          Выйти из группы
        </Button>
      ) : (
        <>
          <p>
            Выйти из группы? Новых сообщений вы больше не увидите, прежняя переписка останется у вас.{' '}
            {alone ? 'Вернуться в эту группу будет нельзя: звать в неё больше некому.' : 'Вернуться можно, если вас позовут снова.'}
          </p>
          <Row>
            <Button variant="danger" size="s" data-testid="group-leave-confirm" disabled={busy} onClick={() => run(() => leaveGroup(id), onLeft)}>
              Выйти
            </Button>
            <Button variant="soft" size="s" disabled={busy} onClick={() => setConfirm(false)}>
              Отмена
            </Button>
          </Row>
        </>
      )}
      {error !== null && <ErrorText data-testid="group-leave-error">{error}</ErrorText>}
    </section>
  )
}
