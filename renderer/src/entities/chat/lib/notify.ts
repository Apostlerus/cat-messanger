import { t } from '@/shared/lang'
import { type ChatInfo, type NotifyLevel } from '../model/types'
import { isGroup } from './saved'

// О чём уведомлять в чате: слова для выбора (core/levels.js)

export interface NotifyOption {
  level: NotifyLevel
  title: string
  hint: string
}

const ALL: NotifyOption = { level: 'all', title: t('Обо всех сообщениях'), hint: t('Звук, уведомление и число на значке Kot') }
const MENTIONS: NotifyOption = { level: 'mentions', title: t('Только когда зовут'), hint: t('По имени (@Имя), всех (@all) или тех, кто на связи (@here)') }
const NONE: NotifyOption = { level: 'none', title: t('Ни о чём'), hint: t('Сообщения приходят молча, их число в списке серое') }

export const NOTIFY_HINT = t('Выбор действует на всех ваших устройствах. Собеседники о нём не узнают. Звонки звонят в любом случае.')

// Упоминания бывают только в группе
export const notifyOptions = (chat: ChatInfo) => (isGroup(chat) ? [ALL, MENTIONS, NONE] : [ALL, NONE])

// Что выбрано, теми же словами, что в окне выбора: строка под «Уведомления…» в меню чата
export const notifyLevel = (chat: ChatInfo) => notifyOptions(chat).find((option) => option.level === chat.notify)?.title ?? ALL.title

// Что выбрано, коротко: подсказка у значка в списке чатов
export const notifyTitle = (chat: ChatInfo) => (chat.notify === 'none' ? t('Без уведомлений') : chat.notify === 'mentions' ? t('Уведомления, только когда зовут') : t('Уведомления обо всём'))
