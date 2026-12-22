import { request } from '@/shared/api'
import { type ChatInfo, type NotifyLevel } from '../model/types'

export const fetchChats = () => request<ChatInfo[]>('chats.list')

// Чат с владельцем адреса. existing: такой чат уже был, вернулся он же
export const createChat = (address: string) => request<{ id: string; invite: string; existing: boolean }>('chats.create', { address })

// Войти по приглашению. id: null — это было приглашение в Kot: о чате попросили, и он появится, когда нас примут
export const joinChat = (invite: string) => request<{ id: string | null; existing: boolean }>('chats.join', { invite })

// Приглашение в чат: строка, которую создатель передаёт собеседнику
export const fetchInvite = (id: string) => request<string>('chats.invite', { id })

// Меняет ключ чата. Собеседник получит новый сам
export const changeChatKey = (id: string) => request<null>('chats.rekey', { id })

// Закрепить чат сверху списка или открепить. Отметка дойдёт до всех своих устройств
export const pinChat = (id: string, on: boolean) => request<null>('chats.pin', { id, on })

// О чём уведомлять в чате. Выбор дойдёт до всех своих устройств
export const setChatNotify = (id: string, level: NotifyLevel) => request<null>('chats.notify', { id, level })

// Отметить весь чат прочитанным, не открывая его: ядро само остановит отметку на конце ленты
export const markChatRead = (id: string) => request<null>('feed.seen', { id, pos: Number.MAX_SAFE_INTEGER - 1 })

// Подпись собеседника по его адресу: её видят только свои устройства. Пустая снимает прежнюю
export const renameContact = (address: string, name: string) => request<null>('contacts.rename', { address, name })
