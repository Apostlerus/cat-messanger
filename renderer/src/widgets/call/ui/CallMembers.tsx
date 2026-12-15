import { type CallSession, type CallSessionState } from '@/features/call'
import { ChatAvatar, PersonAvatar, personOf, type ChatInfo } from '@/entities/chat'
import { Avatar, CloseIcon, cx, IconButton, MicOffIcon, PhoneIcon, Text } from '@/shared/ui'
import { memberStatus, memberTitle } from '../lib/member'
import s from './CallMembers.module.css'

interface Props {
  state: CallSessionState
  session: CallSession
  // Свои чаты: по ним узнаём знакомых
  chats: ChatInfo[]
  className?: string
}

// Люди группового звонка: имя, кто сейчас говорит, у кого выключен микрофон. Организатор видит и тех, кого
// в звонке нет, с причиной, и может позвать человека ещё раз или убрать.
// Пока звонят нам, здесь только остальные: о себе и об организаторе сказано выше. Когда звонок окончен, список
// нужен в одном случае: никто не ответил, и видно почему
export function CallMembers({ state, session, chats, className }: Props) {
  const { call, voices } = state
  if (call === null || call.group === null) return null
  const { host } = call.group
  const incoming = call.stage === 'incoming'
  const running = call.stage !== 'ended' && !incoming
  const members = call.group.members.filter(({ me, n }) => running || (!me && n !== 0))
  if (members.length === 0 || (call.stage === 'ended' && call.reason !== 'nobody')) return null
  // Звонок из группы: людей называем, как в ней
  const room = call.group.room ? (chats.find(({ id }) => id === call.chatId) ?? null) : null
  const people = room !== null && room.group !== null ? room.group.people : []
  return (
    <ul className={cx(s.root, className)} data-testid="call-members">
      {members.map((member) => {
        const chat = chats.find(({ id }) => id === member.chatId) ?? null
        const person = member.me ? null : personOf(people, member.address)
        const title = memberTitle(member, chat, person)
        const here = member.stage === 'active'
        const speaking = running && here && voices.speaking.includes(member.n)
        const muted = running && here && voices.muted.includes(member.n)
        const status = memberStatus(member, state)
        return (
          <li
            key={member.n}
            className={s.member}
            data-testid="call-member"
            data-n={member.n}
            data-stage={member.stage}
            data-reason={member.reason ?? 'none'}
            data-speaking={speaking}
            data-muted={muted}
            data-known={member.me || chat !== null || person !== null}
          >
            {person !== null ? (
              <PersonAvatar person={person} size={32} active={speaking} />
            ) : chat !== null ? (
              <ChatAvatar chat={chat} size={32} active={speaking} />
            ) : (
              <Avatar seed={member.name} name={member.name || title} size={32} active={speaking} />
            )}
            <div className={s.about}>
              <Text as="div" truncate tone={here ? 'default' : 'muted'} size="m" data-testid="call-member-title">
                {title}
              </Text>
              {status !== '' && (
                <Text as="div" tone="muted" size="xs" truncate data-testid="call-member-status">
                  {status}
                </Text>
              )}
            </div>
            {muted && <MicOffIcon size={18} />}
            {host && running && !member.me && member.stage === 'ended' && member.reason !== 'outdated' && (member.address ?? member.chatId) !== null && (
              <IconButton label="Позвать ещё раз" size="s" data-testid="call-member-again" onClick={() => session.callAgain(member)}>
                <PhoneIcon size={18} />
              </IconButton>
            )}
            {host && running && !member.me && (
              <IconButton
                label={here ? 'Убрать из звонка' : member.stage === 'ended' ? 'Убрать из списка' : 'Не звать'}
                size="s"
                data-testid="call-member-remove"
                onClick={() => session.remove(member.n)}
              >
                <CloseIcon size={16} />
              </IconButton>
            )}
          </li>
        )
      })}
    </ul>
  )
}
