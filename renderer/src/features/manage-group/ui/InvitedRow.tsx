import { cancelInvite, inviteToGroup, type GroupInvite } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, ErrorText, Row } from '@/shared/ui'
import { INVITE_REFUSED, INVITE_WAITING } from '../config/texts'
import { PersonLine } from './PersonLine'

// Кого позвали: ждём ответа или получили отказ. Приглашение можно отозвать, а отказавшегося — позвать снова
export function InvitedRow({ id, invite }: { id: string; invite: GroupInvite }) {
  const { busy, error, run } = useAction()
  const refused = invite.state === 'no'
  return (
    <PersonLine data-testid="group-invited" data-state={refused ? 'no' : invite.reach} person={invite} hint={refused ? INVITE_REFUSED : INVITE_WAITING[invite.reach]}>
      <Row>
        {refused && (
          <Button variant="soft" size="s" data-testid="invited-again" disabled={busy} onClick={() => run(() => inviteToGroup(id, [invite.address]))}>
            {t('Позвать снова')}
          </Button>
        )}
        <Button variant="soft" size="s" data-testid="invited-cancel" disabled={busy} onClick={() => run(() => cancelInvite(id, invite.address))}>
          {refused ? t('Убрать из списка') : t('Отозвать приглашение')}
        </Button>
      </Row>
      {error !== null && <ErrorText data-testid="person-error">{error}</ErrorText>}
    </PersonLine>
  )
}
