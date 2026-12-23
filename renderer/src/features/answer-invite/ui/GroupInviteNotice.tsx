import { answerInvite, personName, type GroupInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Notice, Row, Text } from '@/shared/ui'
import s from './GroupInviteNotice.module.css'

interface Props {
  // id чата группы на этом устройстве
  id: string
  group: GroupInfo
  // Можно ли ответить: с отозванного устройства нельзя
  canAnswer: boolean
}

// Вас зовут в группу. Без согласия в неё никто не попадает: участники видят адреса друг друга
export function GroupInviteNotice({ id, group, canAnswer }: Props) {
  const { busy, error, run } = useAction()
  return (
    <Notice tone="accent" className={s.root} data-testid="group-invite">
      <Text weight="bold" data-testid="group-invite-title">
        {group.by === null ? t('Вас зовут в группу «{title}»', { title: group.title }) : t('{name} зовёт вас в группу «{title}»', { name: personName(group.by), title: group.title })}
      </Text>
      <Text tone="muted">
        {t('Если вступите, все участники увидят ваш адрес Kot и имя, а их компьютеры смогут узнать сетевой адрес вашего. Вы увидите всю переписку группы, и прежнюю тоже. Выйти можно в любую минуту.')}
      </Text>
      <Row>
        <Button data-testid="group-invite-yes" disabled={busy || !canAnswer} onClick={() => run(() => answerInvite(id, true))}>
          {t('Вступить')}
        </Button>
        <Button variant="soft" data-testid="group-invite-no" disabled={busy || !canAnswer} onClick={() => run(() => answerInvite(id, false))}>
          {t('Отказаться')}
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="group-invite-error">{error}</ErrorText>}
    </Notice>
  )
}
