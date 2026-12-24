import { useState } from 'react'
import { leaveGroup, stayInGroup, type GroupPerson } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row, Text } from '@/shared/ui'
import { LEAVING_TEXT } from '../config/texts'
import { leavePlan } from '../lib/rights'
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

// Выйти из группы: кнопка и вопрос «точно?» (leavePlan)
export function LeaveGroup({ id, leading, alone, leaving, successor, ask = false, onLeft }: Props) {
  const [confirm, setConfirm] = useState(ask)
  const { busy, error, run } = useAction()

  if (leaving) {
    return (
      <section className={s.root} data-testid="group-leaving">
        <Text tone="warning">{LEAVING_TEXT}</Text>
        <Row>
          <Button variant="soft" size="s" data-testid="group-stay" disabled={busy} onClick={() => run(() => stayInGroup(id))}>
            {t('Не выходить')}
          </Button>
        </Row>
        {error !== null && <ErrorText data-testid="group-leave-error">{error}</ErrorText>}
      </section>
    )
  }

  const plan = leavePlan({ leading, alone, successor })
  // Передать некому — выход ждёт; окно при этом остаётся открытым и показывает, что ждём
  const leave = () => run(() => leaveGroup(id, plan.heir), plan.waits ? () => setConfirm(false) : onLeft)

  return (
    <section className={s.root}>
      {!confirm ? (
        <Button variant="dangerOutline" size="s" data-testid="group-leave" onClick={() => setConfirm(true)}>
          {t('Выйти из группы')}
        </Button>
      ) : (
        <>
          <p data-testid="group-leave-question">{plan.question}</p>
          <Row>
            <Button variant="danger" size="s" data-testid="group-leave-confirm" disabled={busy} onClick={leave}>
              {t('Выйти')}
            </Button>
            <Button variant="soft" autoFocus size="s" disabled={busy} onClick={() => setConfirm(false)}>
              {t('Отмена')}
            </Button>
          </Row>
        </>
      )}
      {error !== null && <ErrorText data-testid="group-leave-error">{error}</ErrorText>}
    </section>
  )
}
