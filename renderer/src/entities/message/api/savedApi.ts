import { request, secretRequest } from '@/shared/api'
import { type CardDraft, type DueReminder, type Snooze } from '../model/types'

// Чат «Сохранённые» (core/saved.js). Если его ещё нет, ядро заведёт
export const openSaved = () => request<{ id: string }>('saved.open')

// Положить туда копию сообщения на месте pos чата id
export const keepMessage = (id: string, pos: number) => request<null>('saved.keep', { id, pos })

// Список дел, напоминание или пароль: завести и исправить
export const addCard = (card: CardDraft) => request<{ id: string }>('saved.add', { card })
export const editCard = (id: string, pos: number, card: CardDraft) => request<null>('saved.edit', { id, pos, card })

// Отметить дело или снять отметку
export const tickItem = (id: string, pos: number, item: string, on: boolean) => request<null>('saved.tick', { id, pos, item, on })

// Напоминание: «Готово» и «Отложить»
export const finishReminder = (id: string, pos: number) => request<null>('saved.done', { id, pos })
export const snoozeReminder = (id: string, pos: number, until: Snooze) => request<null>('saved.snooze', { id, pos, until })

// Какие напоминания уже сработали. Дальше о них сообщает событие reminders
export const fetchReminders = () => request<{ due: DueReminder[]; next: number | null }>('saved.reminders')

// Пароли открывает код-пароль Kot (electron/secrets.js). enabled — задан ли он; until — до какого времени пароли
// открыты, null — закрыты; length — сколько в коде знаков, null — неизвестно. Об изменении сообщает событие secrets
export interface SecretState {
  enabled: boolean
  until: number | null
  length?: number | null
}
export const fetchSecretState = () => secretRequest<SecretState>('state')
export const openSecrets = (passcode: string) => secretRequest<SecretState>('open', { passcode })

// Пароль и заметка к нему
export const readSecret = (id: string, pos: number) => secretRequest<{ password: string; note: string }>('read', { id, pos })

// Скопировать пароль, не показывая его окну. wipe — через сколько миллисекунд он сотрётся из буфера обмена
export const copySecret = (id: string, pos: number) => secretRequest<{ wipe: number }>('copy', { id, pos })
