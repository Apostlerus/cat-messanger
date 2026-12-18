import { useState } from 'react'
import { leaveGroup, personName, stayInGroup, type GroupPerson } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '@/shared/ui'
import s from './LeaveGroup.module.css'

interface Props {
  id: string
  // Ведём ли группу мы: тогда, выходя, её передают
  leading: boolean
  // Кроме нас в группе никого
  alone: boolean
  // Мы уже вышли бы, но ждём, кому передать группу
  leaving: boolean
  // Кому перейдёт группа, если выйти сейчас: помощник, а без него — участник на связи. null — некому
  successor: GroupPerson | null
  // Сразу задать вопрос «Выйти?», без кнопки «Выйти из группы»
  ask?: boolean
  onLeft: () => void
}

// Выйти из группы: кнопка и вопрос «точно?». Кто ведёт группу, выходя, передаёт её помощнику, а без него —
// участнику на связи; если и таких нет — первому, кто появится
export function LeaveGroup({ id, leading, alone, leaving, successor, ask = false, onLeft }: Props) {
  const [confirm, setConfirm] = useState(ask)
  const { busy, error, run } = useAction()
  const handing = leading && !alone

  if (leaving) {
    return (
      <section className={s.root} data-testid="group-leaving">
        <Text tone="warning">
          Вы выходите из группы. Сейчас никого из участников нет в сети: группу примет тот, кто появится первым, и тогда вы выйдете.
          Для этого Kot на этом устройстве должен быть запущен.
        </Text>
        <Row>
          <Button variant="soft" size="s" data-testid="group-stay" disabled={busy} onClick={() => run(() => stayInGroup(id))}>
            Не выходить
          </Button>
        </Row>
        {error !== null && <ErrorText data-testid="group-leave-error">{error}</ErrorText>}
      </section>
    )
  }

  const question = !handing
    ? 'Выйти из группы?'
    : successor !== null
      ? `Выйти из группы? Вести её дальше будет ${personName(successor)}: ${successor.helper ? 'это ваш помощник' : 'сейчас в сети'}.`
      : 'Выйти из группы? Сейчас никого из участников нет в сети. Группу примет тот, кто появится первым, и тогда вы выйдете.'
  const after = alone ? 'Вернуться в эту группу будет нельзя: звать в неё больше некому.' : 'Вернуться можно, если вас позовут снова.'
  // Передать некому — выход ждёт; окно при этом остаётся открытым и показывает, что ждём
  const leave = () => run(() => leaveGroup(id, handing && successor !== null ? successor.address : null), handing && successor === null ? () => setConfirm(false) : onLeft)

  return (
    <section className={s.root}>
      {!confirm ? (
        <Button variant="dangerOutline" size="s" data-testid="group-leave" onClick={() => setConfirm(true)}>
          Выйти из группы
        </Button>
      ) : (
        <>
          <p data-testid="group-leave-question">
            {question} Новых сообщений вы больше не увидите, прежняя переписка останется у вас. {after}
          </p>
          <Row>
            <Button variant="danger" size="s" data-testid="group-leave-confirm" disabled={busy} onClick={leave}>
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
