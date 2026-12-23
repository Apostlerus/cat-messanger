import { t } from '@/shared/lang'
import { type ChatInfo } from '../model/types'

type Kind = Pick<ChatInfo, 'group'>

// Чат «Сохранённые» (core/saved.js): заметки самому себе. Видят его только свои устройства
export const isSaved = (chat: Kind) => chat.group !== null && chat.group.saved

// Группа людей: «Сохранённые» для ядра тоже группа, но для человека — нет
export const isGroup = (chat: Kind) => chat.group !== null && !chat.group.saved

export const SAVED_TITLE = t('Сохранённые')
export const SAVED_HINT = t('Заметки, списки дел, напоминания, пароли')
