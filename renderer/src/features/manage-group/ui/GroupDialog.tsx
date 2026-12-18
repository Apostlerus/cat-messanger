import { useState } from 'react'
import { canEraseIn, ChatAvatar, chatKeyState, chatStatus, chatTitle, membersOf, personName, personOf, type ChatInfo, type GroupInfo } from '@/entities/chat'
import { Button, Dialog, Label, Text } from '@/shared/ui'
import { EraseDialog } from './EraseDialog'
import { InvitedRow } from './InvitedRow'
import { InviteDialog } from './InviteDialog'
import { LeaveGroup } from './LeaveGroup'
import { MemberRow } from './MemberRow'
import { RenameGroup } from './RenameGroup'
import { TakeOver } from './TakeOver'
import s from './GroupDialog.module.css'

interface Props {
  chat: ChatInfo
  group: GroupInfo
  // Все чаты: из них выбирают, кого позвать
  chats: ChatInfo[]
  // Можно ли писать в группу с этого устройства: кто не может писать, тот её и не ведёт
  canWrite: boolean
  // Открыть сразу с вопросом «Выйти из группы?» или «Удалить группу?»: так просят из меню чата в списке
  ask?: 'leave' | 'erase' | null
  onClose: () => void
}

// Сведения о группе: кто в ней, кого зовут, когда менялся ключ. Тому, кто её ведёт, и его помощникам — ещё
// и управление составом; что из этого можно помощнику, решает ядро (core/groupbase.js), здесь — только кнопки
export function GroupDialog({ chat, group, chats, canWrite, ask = null, onClose }: Props) {
  const [inviting, setInviting] = useState(false)
  const [erasing, setErasing] = useState(ask === 'erase')
  const members = membersOf(chat)
  const leading = group.leading && canWrite
  const managing = leading || (group.helping && canWrite)
  const heir = personOf(group.people, group.heir)

  if (inviting && managing) return <InviteDialog chat={chat} group={group} chats={chats} onBack={() => setInviting(false)} onClose={onClose} />
  if (erasing && canEraseIn(chat)) return <EraseDialog chat={chat} onBack={ask === 'erase' ? onClose : () => setErasing(false)} onClose={onClose} />

  return (
    <Dialog title="Группа" onClose={onClose}>
      <div className={s.card}>
        <ChatAvatar chat={chat} size={64} />
        <div className={s.cardText}>
          <Text as="div" size="xl" weight="bold" className={s.title} data-testid="group-title">
            {chatTitle(chat)}
          </Text>
          <Text as="div" tone="muted">
            {chatStatus(chat)}
          </Text>
        </div>
      </div>
      {managing && <RenameGroup id={chat.id} title={group.title} />}

      {heir !== null && (
        <Text tone="warning" data-testid="group-heir">
          Группа передаётся: {personName(heir)}. Вести её этот человек начнёт, когда окажется в сети, а до этого состав не
          изменить.
        </Text>
      )}

      {group.vacant && canWrite && <TakeOver id={chat.id} />}

      <section className={s.section}>
        <Label>Участники</Label>
        <div className={s.list}>
          {members.map((person) => (
            <MemberRow
              key={person.address}
              id={chat.id}
              person={person}
              canLead={leading && !person.me}
              canRemove={managing && !person.me && !person.admin && (leading || !person.helper)}
              outdated={members.filter((one) => !one.ready)}
            />
          ))}
        </div>
        {managing && (
          <Button variant="soft" size="s" data-testid="group-invite-open" onClick={() => setInviting(true)}>
            Позвать людей
          </Button>
        )}
      </section>

      {managing && group.invites.length > 0 && (
        <section className={s.section}>
          <Label>Приглашения</Label>
          <div className={s.list}>
            {group.invites.map((invite) => (
              <InvitedRow key={invite.address} id={chat.id} invite={invite} />
            ))}
          </div>
        </section>
      )}

      <section className={s.section}>
        <Label>Ключ группы</Label>
        <p data-testid="group-key-state">{chatKeyState(chat)}</p>
      </section>

      {canWrite && (
        <LeaveGroup
          id={chat.id}
          leading={group.leading}
          alone={members.length === 1}
          leaving={group.leaving}
          successor={personOf(group.people, group.successor)}
          ask={ask === 'leave'}
          onLeft={onClose}
        />
      )}
      {canEraseIn(chat) && (
        <section className={s.section}>
          <Button variant="dangerOutline" size="s" data-testid="group-erase" onClick={() => setErasing(true)}>
            Удалить группу
          </Button>
        </section>
      )}
    </Dialog>
  )
}
