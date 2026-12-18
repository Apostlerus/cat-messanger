import { request } from '@/shared/api'
import { type ReachState } from '../model/types'

// Сколько человек в группе вместе с тем, кто её ведёт. Следит за этим ядро (core/groupbase.js), здесь — подсказка
export const GROUP_LIMIT = 30

// people — адреса тех, кого позвать: с каждым уже должен быть чат
export const createGroup = (title: string, people: string[]) => request<{ id: string }>('groups.create', { title, people })

export const inviteToGroup = (id: string, people: string[]) => request<null>('groups.invite', { id, people })

// Отозвать приглашение или убрать из списка того, кто отказался
export const cancelInvite = (id: string, address: string) => request<null>('groups.uninvite', { id, address })

// Ответить на приглашение: вступить или отказаться
export const answerInvite = (id: string, yes: boolean) => request<null>('groups.answer', { id, yes })

export const removeFromGroup = (id: string, address: string) => request<null>('groups.remove', { id, address })

// Передать группу другому участнику: дальше её ведёт он
export const handGroup = (id: string, address: string) => request<null>('groups.hand', { id, address })

// Назначить участника помощником (on) или снять
export const helpInGroup = (id: string, address: string, on: boolean) => request<null>('groups.help', { id, address, on })

// Вести группу вместо того, кого давно не видно: это может помощник
export const takeOverGroup = (id: string) => request<null>('groups.takeover', { id })

export const renameGroup = (id: string, title: string) => request<null>('groups.rename', { id, title })

// Выйти из группы. Кто её ведёт, передаёт её heir; heir = null — первому участнику, кто появится на связи
export const leaveGroup = (id: string, heir: string | null = null) => request<null>('groups.leave', { id, heir })

// Передумать выходить, пока группу ещё некому передать
export const stayInGroup = (id: string) => request<null>('groups.stay', { id })

// Удалить со всех своих устройств группу, из которой вышли или исключены
export const eraseGroup = (id: string) => request<null>('groups.erase', { id })

// Кого можно позвать в группу: собеседники, с которыми чат уже готов
export const fetchCandidates = () => request<{ chatId: string; state: ReachState }[]>('groups.reach')
