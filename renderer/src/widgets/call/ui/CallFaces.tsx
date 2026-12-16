import { type CallSessionState } from '@/features/call'
import { type ChatInfo } from '@/entities/chat'
import { cx } from '@/shared/ui'
import { memberLooks } from '../lib/member'
import { MemberAvatar } from './MemberAvatar'
import s from './CallFaces.module.css'

interface Props {
  state: CallSessionState
  chats: ChatInfo[]
  className?: string
}

// Люди группового звонка кружками под видео: кто говорит, обведён. Подробный список — на плашке (CallMembers)
export function CallFaces({ state, chats, className }: Props) {
  const { call, voices } = state
  if (call === null || call.group === null || call.stage !== 'active') return null
  const lookOf = memberLooks(state, chats)
  const here = call.group.members.filter(({ stage }) => stage === 'active')
  return (
    <ul className={cx(s.root, className)} data-testid="call-faces">
      {here.map((member) => {
        const look = lookOf(member)
        const speaking = voices.speaking.includes(member.n)
        return (
          <li key={member.n} className={s.face} title={look.title} data-testid="call-face" data-n={member.n} data-speaking={speaking}>
            <MemberAvatar member={member} look={look} size={40} active={speaking} />
          </li>
        )
      })}
    </ul>
  )
}
