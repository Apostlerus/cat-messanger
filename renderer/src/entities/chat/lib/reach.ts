import { t } from '@/shared/lang'
import { type ChatInfo, type GroupInfo, type ReachState } from '../model/types'

// Можно ли позвать человека сейчас — словами, под его именем в выборе (GroupCandidates)
export const REACH_TEXTS: Record<ReachState, string> = {
  online: t('на связи'),
  offline: t('не в сети: приглашение дойдёт, когда вы оба окажетесь в сети'),
  outdated: t('нужна новая версия Kot: приглашение дойдёт после обновления')
}

export const NOBODY_TO_INVITE = t('Звать пока некого. Позвать можно тех, с кем у вас есть чат и кто в него уже вошёл.')

// Кого можно позвать: собеседники тех чатов, что назвало ядро (reach — ответ groups.reach), кроме тех, чьи адреса
// в present. Приглашение идёт по чату на двоих, поэтому других здесь нет
export const candidatesOf = (chats: ChatInfo[], reach: Map<string, ReachState>, present: string[]) =>
  chats.filter(({ id, peer }) => reach.has(id) && peer !== null && !present.includes(peer))

// Адреса тех, кто уже в группе или кого уже зовут: второй раз их не позвать
export const presentIn = (group: GroupInfo) => [...group.people.filter(({ member }) => member), ...group.invites.filter(({ state }) => state === 'asked')].map(({ address }) => address)

// Адреса собеседников в этих чатах
export const addressesOf = (chats: ChatInfo[], ids: string[]) => chats.flatMap(({ id, peer }) => (peer !== null && ids.includes(id) ? [peer] : []))
