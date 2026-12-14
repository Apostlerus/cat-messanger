import { type CallSessionState } from '@/features/call'
import { type CallMember } from '@/entities/call'
import { chatTitle, type ChatInfo } from '@/entities/chat'

// Как назвать человека в групповом звонке. Знакомого — так же, как в списке чатов; незнакомого — как он
// назвал себя сам: адреса его мы не знаем
export function memberTitle({ me, name }: CallMember, chat: ChatInfo | null): string {
  if (me) return 'Вы'
  return chat !== null ? chatTitle(chat) : name || 'Без имени'
}

// Почему человека в звонке нет
const ABSENT: Record<string, string> = {
  declined: 'звонок отклонён',
  busy: 'уже разговаривает',
  'no-answer': 'ответа нет',
  offline: 'не в сети',
  outdated: 'нужна новая версия Kot',
  failed: 'не удалось соединиться напрямую',
  lost: 'связь оборвалась',
  hangup: 'не в звонке'
}

// Что сейчас с человеком, второй строкой. Пустая строка — просто разговаривает
export function memberStatus(member: CallMember, { lines, voices, call }: CallSessionState): string {
  if (member.stage === 'ended') return ABSENT[member.reason ?? 'hangup'] ?? ABSENT.hangup
  if (member.stage === 'ringing') return 'ждём ответа…'
  if (member.stage !== 'active') return call !== null && call.group !== null && call.group.host ? 'ищем в сети…' : 'ещё не отвечает'
  if (lines[member.n] === 'connecting') return 'соединяемся…'
  if (lines[member.n] === 'lost') return 'связь пропала, восстанавливаем…'
  if (voices.muted.includes(member.n)) return 'микрофон выключен'
  return member.n === 0 && !member.me ? 'организатор' : ''
}
