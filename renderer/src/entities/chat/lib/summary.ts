import { formatDay, formatTime } from '@/shared/lib'
import { type ChatInfo } from '../model/types'

// Значок картинки в списке чатов: рамка и признак цветного вида (без него Windows рисует её одним цветом)
const PICTURE = '\u{1F5BC}\u{FE0F}'

// Строка под названием чата: последнее сообщение или то, чего чат ждёт.
// mine — последнее сообщение своё: перед ним стоит «Вы: »
export function chatPreview(chat: ChatInfo): { mine: boolean; text: string } {
  if (chat.last !== null) {
    // У картинки показываем подпись, а без подписи — слово «Картинка»
    const text = chat.last.image ? PICTURE + ' ' + (chat.last.text || 'Картинка') : chat.last.text
    return { mine: chat.last.mine, text }
  }
  if (chat.state === 'waiting') return { mine: false, text: 'Ждём данные чата: никого из него нет в сети' }
  if (chat.state === 'joining') return { mine: false, text: 'Входим в чат' }
  if (chat.state === 'revoked') return { mine: false, text: 'Устройство отозвано' }
  return { mine: false, text: chat.peerJoined ? 'Сообщений пока нет' : 'Собеседник ещё не вошёл' }
}

// Когда было последнее сообщение: время, если сегодня, иначе день. Пустая строка — сообщений нет
export function chatWhen(chat: ChatInfo): string {
  if (chat.last === null) return ''
  // История (написано до входа этого устройства) показана по времени написания, остальное — по приходу
  const moment = chat.last.history ? chat.last.ts : chat.last.at
  const day = formatDay(moment)
  return day === 'сегодня' ? formatTime(moment) : day
}

// Число в кружке непрочитанных. Ядро дальше тысячи не считает
export const unreadLabel = (count: number) => (count >= 1000 ? '999+' : String(count))

// Состояние чата словами: строка под названием в шапке
export function chatStatus(chat: ChatInfo): string {
  if (chat.state === 'revoked') return 'это устройство отозвано: писать с него нельзя'
  if (chat.state === 'waiting') return 'ждём данные чата: нужен в сети тот, у кого чат уже есть'
  if (chat.state === 'joining') return 'входим в чат…'
  if (!chat.peerJoined) return 'собеседник ещё не вошёл'
  if (chat.moving) return 'ключ сменился, ждём новую переписку'
  if (chat.peerBehind) return 'собеседник ещё не получил новый ключ'
  return 'чат на двоих, шифруется'
}

// Ключ чата словами: когда менялся и у всех ли новый
export function chatKeyState(chat: ChatInfo): string {
  if (chat.moving) return 'Сменился, но новая переписка сюда ещё не пришла: для этого в сети нужен собеседник или другое ваше устройство.'
  if (chat.changedAt === null) return 'Им зашифрована переписка. С создания чата не менялся.'
  const when = 'Сменён ' + formatDay(chat.changedAt) + ' в ' + formatTime(chat.changedAt) + '.'
  return chat.peerBehind ? when + ' Собеседник новый ключ ещё не получил: получит сам, когда вы оба окажетесь в сети.' : when
}
