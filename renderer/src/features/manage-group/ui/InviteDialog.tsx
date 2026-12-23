import { useState } from 'react'
import { addressesOf, GROUP_LIMIT, GroupCandidates, inviteToGroup, presentIn, type ChatInfo, type GroupInfo } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'
import { HISTORY_WARNING } from '../config/texts'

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
  const present = presentIn(group)
  const room = GROUP_LIMIT - present.length

  return (
    <Dialog title={t('Позвать в группу')} onClose={onClose}>
      <Text tone="warning" data-testid="group-history-warning">
        {HISTORY_WARNING}
      </Text>
      <GroupCandidates chats={chats} present={present} room={room} picked={picked} onChange={setPicked} />
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        {picked.length >= room && (
          <Text as="span" tone="muted">
            {t('Больше мест нет')}
          </Text>
        )}
        <Button variant="soft" onClick={onBack}>
          {t('Назад')}
        </Button>
        <Button data-testid="group-invite-submit" disabled={busy || picked.length === 0} onClick={() => run(() => inviteToGroup(chat.id, addressesOf(chats, picked)), onBack)}>
          {t('Позвать{count}', { count: picked.length > 0 ? ' (' + picked.length + ')' : '' })}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
