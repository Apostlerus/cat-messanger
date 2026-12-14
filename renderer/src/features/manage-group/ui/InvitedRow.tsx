import { cancelInvite, inviteToGroup, type GroupInvite } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row } from '@/shared/ui'
import { PersonLine } from './PersonLine'

const WAITING: Record<GroupInvite['reach'], string> = {
  online: 'ждём ответа',
  offline: 'ждём ответа, сейчас не в сети',
  outdated: 'нужно обновить Kot: старая версия групп не знает'
}

// Кого позвали: ждём ответа или получили отказ. Приглашение можно отозвать, а отказавшегося — позвать снова
export function InvitedRow({ id, invite }: { id: string; invite: GroupInvite }) {
  const { busy, error, run } = useAction()
  const refused = invite.state === 'no'
  return (
    <PersonLine data-testid="group-invited" data-state={refused ? 'no' : invite.reach} person={invite} hint={refused ? 'приглашение отклонено' : WAITING[invite.reach]}>
      <Row>
        {refused && (
          <Button variant="soft" size="s" data-testid="invited-again" disabled={busy} onClick={() => run(() => inviteToGroup(id, [invite.address]))}>
            Позвать снова
          </Button>
        )}
        <Button variant="soft" size="s" data-testid="invited-cancel" disabled={busy} onClick={() => run(() => cancelInvite(id, invite.address))}>
          {refused ? 'Убрать из списка' : 'Отозвать приглашение'}
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="person-error">{error}</ErrorText>}
    </PersonLine>
  )
}
