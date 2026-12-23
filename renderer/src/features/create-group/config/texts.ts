import { GROUP_LIMIT } from '@/entities/chat'
import { t } from '@/shared/lang'

// Слова новой группы: одни и те же на компьютере и на телефоне
export const TITLE_EXAMPLE = t('Например, Дача')
export const CREATE_HINT = t('До {groupLimit} человек вместе с вами. Каждый получит приглашение и решит сам. Участники видят адреса друг друга, а звать, исключать и переименовывать группу можете только вы. Позвать людей можно и потом.', { groupLimit: GROUP_LIMIT })
