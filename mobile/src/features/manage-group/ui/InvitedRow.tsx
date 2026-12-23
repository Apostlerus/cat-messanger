import { useState } from 'react'
import { cancelInvite, inviteToGroup, personName, type GroupInvite } from '@/entities/chat'
import { INVITE_REFUSED, INVITE_WAITING } from '@/features/manage-group'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ErrorText, MenuRow, Sheet } from '~/shared/ui'
import { PersonHead, PersonLine } from './PersonLine'

// Кого позвали: ждём ответа или получили отказ. Нажатие открывает панель: приглашение можно отозвать,
// а отказавшегося — позвать снова
export function InvitedRow({ id, invite }: { id: string; invite: GroupInvite }) {
  const [open, setOpen] = useState(false)
  const { busy, error, run } = useAction()
  const refused = invite.state === 'no'
  const hint = refused ? INVITE_REFUSED : INVITE_WAITING[invite.reach]
  const close = () => setOpen(false)
  return (
    <>
      <PersonLine testID="invited" person={invite} name={personName(invite)} hint={hint} onPress={() => setOpen(true)} />
      {open && (
        <Sheet onClose={close} testID="invited-sheet">
          <PersonHead person={invite} name={personName(invite)} hint={hint} />
          {refused && <MenuRow icon="AddPerson" label={t('Позвать снова')} disabled={busy} testID="invited-again" onPress={() => run(() => inviteToGroup(id, [invite.address]), close)} />}
          <MenuRow icon="Close" tone="danger" label={refused ? t('Убрать из списка') : t('Отозвать приглашение')} disabled={busy} testID="invited-cancel" onPress={() => run(() => cancelInvite(id, invite.address), close)} />
          {error !== null && <ErrorText testID="person-error">{error}</ErrorText>}
        </Sheet>
      )}
    </>
  )
}
