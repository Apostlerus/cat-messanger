import { type Reach } from '@/entities/call'
import { t } from '@/shared/lang'

// Сколько человек в звонке вместе с тем, кто его держит. Следит за этим ядро (core/group.js), здесь — подсказка
export const MAX_PEOPLE = 10

// Можно ли позвать человека в групповой звонок из меню
export const GATHER_STATES: Record<Reach['state'], string> = {
  online: t('на связи'),
  offline: t('не в сети'),
  outdated: t('нужна новая версия Kot: групповых звонков эта не умеет')
}

// То же о звонке из группы: остальные увидят его и сами
export const ROOM_STATES: Record<Reach['state'], string> = {
  online: t('на связи'),
  offline: t('не в сети: увидит звонок, если появится, пока он идёт'),
  outdated: t('нужна новая версия Kot: звонков из группы эта не умеет')
}

export const NOBODY_TO_GATHER = t('Звать пока некого. Позвать можно тех, с кем у вас есть чат и кто в него уже вошёл.')

// Что сказать над списком участников группы
export const roomHint = (nobody: boolean) =>
  nobody
    ? t('Звать некого: все участники группы уже в звонке.')
    : t('До {maxPeople} человек вместе с вами, с камерами и показом экрана. Отмеченным позвоним, остальные увидят в группе, что идёт звонок, и смогут войти сами.', { maxPeople: MAX_PEOPLE })
