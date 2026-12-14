import { useState } from 'react'
import { addressesOf, GROUP_LIMIT, GroupCandidates, inviteToGroup, type ChatInfo, type GroupInfo } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'

interface Props {
  chat: ChatInfo
  group: GroupInfo
  chats: ChatInfo[]
  onBack: () => void
  onClose: () => void
}

// Позвать людей в группу, которая уже есть
export function InviteDialog({ chat, group, chats, onBack, onClose }: Props) {
  const [picked, setPicked] = useState<string[]>([])
  const { busy, error, run } = useAction()
  const present = [...group.people.filter(({ member }) => member), ...group.invites.filter(({ state }) => state === 'asked')].map(({ address }) => address)
  const room = GROUP_LIMIT - present.length

  return (
    <Dialog title="Позвать в группу" onClose={onClose}>
      <Text tone="warning" data-testid="group-history-warning">
        Новые участники увидят всю прежнюю переписку группы, с первого сообщения.
      </Text>
      <GroupCandidates chats={chats} present={present} room={room} picked={picked} onChange={setPicked} />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {picked.length >= room && (
          <Text as="span" tone="muted">
            Больше мест нет
          </Text>
        )}
        <Button variant="soft" onClick={onBack}>
          Назад
        </Button>
        <Button data-testid="group-invite-submit" disabled={busy || picked.length === 0} onClick={() => run(() => inviteToGroup(chat.id, addressesOf(chats, picked)), onBack)}>
          {'Позвать' + (picked.length > 0 ? ' (' + picked.length + ')' : '')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
