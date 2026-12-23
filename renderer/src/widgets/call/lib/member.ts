import { type CallSessionState } from '@/features/call'
import { type CallMember } from '@/entities/call'
import { chatTitle, personName, personOf, type ChatInfo, type GroupPerson } from '@/entities/chat'
import { t } from '@/shared/lang'

// Как назвать человека в групповом звонке. В звонке из группы — так же, как в самой группе. Знакомого — так же,
// как в списке чатов; незнакомого — как он назвал себя сам: адреса его мы не знаем
export function memberTitle({ me, name }: CallMember, chat: ChatInfo | null, person: GroupPerson | null = null): string {
  if (me) return t('Вы')
  if (person !== null) return personName(person)
  return chat !== null ? chatTitle(chat) : name || t('Без имени')
}

// Кто этот участник группового звонка для нас: свой чат с ним, человек из группы и как его назвать
export interface MemberLook {
  chat: ChatInfo | null
  person: GroupPerson | null
  title: string
}

// Как узнавать людей группового звонка. В звонке из группы — по самой группе, иначе по своим чатам
export function memberLooks({ call }: CallSessionState, chats: ChatInfo[]): (member: CallMember) => MemberLook {
  const room = call !== null && call.group !== null && call.group.room ? (chats.find(({ id }) => id === call.chatId) ?? null) : null
  const people = room !== null && room.group !== null ? room.group.people : []
  return (member) => {
    const chat = chats.find(({ id }) => id === member.chatId) ?? null
    const person = member.me ? null : personOf(people, member.address)
    return { chat, person, title: memberTitle(member, chat, person) }
  }
}

// Чья картинка стоит крупно в групповом звонке, словами: «Вера» или «Вера показывает экран». Пустая строка — не групповой
// звонок или картинки нет
export function shownTitle(state: CallSessionState, chats: ChatInfo[]): string {
  const { call, picture, pictureFrom, pictureScreen } = state
  if (call === null || call.group === null || picture === null || pictureFrom === null) return ''
  const member = call.group.members.find(({ n }) => n === pictureFrom)
  const title = member === undefined ? t('Участник') : memberLooks(state, chats)(member).title
  return pictureScreen ? t('{title} показывает экран', { title }) : title
}

// Почему человека в звонке нет
const ABSENT: Record<string, string> = {
  declined: t('звонок отклонён'),
  busy: t('уже разговаривает'),
  'no-answer': t('ответа нет'),
  offline: t('не в сети'),
  outdated: t('нужна новая версия Kot'),
  failed: t('не удалось соединиться напрямую'),
  lost: t('связь оборвалась'),
  hangup: t('не в звонке')
}

// Что сейчас с человеком, второй строкой. Пустая строка — просто разговаривает
export function memberStatus(member: CallMember, { lines, voices, call }: CallSessionState): string {
  if (member.stage === 'ended') return ABSENT[member.reason ?? 'hangup'] ?? ABSENT.hangup
  if (member.stage === 'ringing') return t('ждём ответа…')
  // Звонок из группы перешёл к нам, а человек ещё не вошёл к нам снова
  if (member.stage === 'moving') return t('соединяемся…')
  if (member.stage !== 'active') return call !== null && call.group !== null && call.group.host ? t('ищем в сети…') : t('ещё не отвечает')
  if (lines[member.n] === 'connecting') return t('соединяемся…')
  if (lines[member.n] === 'lost') return t('связь пропала, восстанавливаем…')
  if (voices.muted.includes(member.n)) return t('микрофон выключен')
  // В звонке из группы держащий может смениться, и для людей это ничего не значит
  return member.n === 0 && !member.me && call !== null && call.group !== null && !call.group.room ? t('организатор') : ''
}
