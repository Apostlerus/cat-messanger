import { formatDay, formatPeople, formatTime, formatWhen } from '@/shared/lib'
import { type ChatInfo, type GroupInfo } from '../model/types'
import { eventText, personName, personOf } from './person'
import { presenceText } from './presence'
import { isSaved, SAVED_HINT } from './saved'

// Значок картинки в списке чатов: рамка и признак цветного вида (без него Windows рисует её одним цветом)
const PICTURE = '\u{1F5BC}\u{FE0F}'
// Скрепка и микрофон: файл и голосовое
const FILE = '\u{1F4CE}'
const VOICE = '\u{1F3A4}'

// Строка под названием чата: последнее сообщение или то, чего чат ждёт.
// author — чьё последнее сообщение: «Вы», а в группе ещё и имя участника. null — подписывать нечего
export function chatPreview(chat: ChatInfo): { author: string | null; text: string } {
  const { group, last } = chat
  if (group !== null && chat.state === 'invited') {
    return { author: null, text: group.by === null ? 'Вас зовут в группу' : personName(group.by) + ' зовёт вас в группу' }
  }
  if (last !== null) {
    if (group !== null && last.event !== null) return { author: null, text: eventText(last.event, last.author, group.people) }
    // У картинки и файла показываем подпись, а без подписи — слово «Картинка» или имя файла. У голосового — слово
    const text = last.voice
      ? VOICE + ' Голосовое сообщение'
      : last.file !== null
        ? FILE + ' ' + (last.text || last.file)
        : last.image
          ? PICTURE + ' ' + (last.text || 'Картинка')
          : last.text
    // «Сохранённые» пишет только сам человек: подписывать его незачем
    if (isSaved(chat)) return { author: null, text }
    const author = group === null ? null : personOf(group.people, last.author)
    return { author: last.mine ? 'Вы' : author === null ? null : personName(author), text }
  }
  if (isSaved(chat) && chat.state === 'ready') return { author: null, text: SAVED_HINT }
  if (group !== null) return { author: null, text: groupStatus(chat, group) }
  if (chat.state === 'waiting') return { author: null, text: 'Ждём данные чата: никого из него нет в сети' }
  if (chat.state === 'joining') return { author: null, text: 'Входим в чат' }
  if (chat.state === 'revoked') return { author: null, text: 'Устройство отозвано' }
  return { author: null, text: chat.peerJoined ? 'Сообщений пока нет' : 'Собеседник ещё не вошёл' }
}

// Когда было последнее сообщение: время, если сегодня, иначе день. Пустая строка — сообщений нет
export function chatWhen(chat: ChatInfo): string {
  // Вместо последнего сообщения — приглашение в группу
  const asked = chat.state === 'invited' && chat.group !== null ? chat.group.askedAt : null
  if (chat.last === null && asked === null) return ''
  // История (написано до входа этого устройства) показана по времени написания, остальное — по приходу
  const moment = asked ?? (chat.last!.history ? chat.last!.ts : chat.last!.at)
  return formatWhen(moment)
}

// Число в кружке непрочитанных. Ядро дальше тысячи не считает
export const unreadLabel = (count: number) => (count >= 1000 ? '999+' : String(count))

// Состояние группы словами
function groupStatus(chat: ChatInfo, group: GroupInfo): string {
  if (group.saved && chat.state === 'ready' && !group.outdated) return chat.moving ? 'ключ сменился, ждём записи с другого вашего устройства' : 'видно только на ваших устройствах'
  if (group.saved && chat.state === 'waiting') return 'ждём записи: нужно в сети другое ваше устройство'
  if (chat.state === 'invited') return 'вас зовут в группу'
  if (chat.state === 'left') return 'вы вышли из этой группы'
  if (chat.state === 'removed') return 'вас исключили из этой группы'
  if (chat.state === 'revoked') return 'это устройство отозвано: писать с него нельзя'
  if (chat.state === 'waiting') return group.agreed ? 'ждём ключ группы: нужен в сети тот, кто вас позвал' : 'ждём данные группы: нужен в сети кто-нибудь из неё'
  if (chat.state === 'joining') return 'входим в группу…'
  if (group.outdated) return 'группу ведут в новой версии Kot: обновите приложение'
  if (chat.moving) return 'ключ сменился, ждём новую переписку'
  return formatPeople(group.people.filter((person) => person.member).length) + ', шифруется'
}

// Состояние чата словами: строка под названием в шапке
export function chatStatus(chat: ChatInfo): string {
  if (chat.group !== null) return groupStatus(chat, chat.group)
  if (chat.state === 'revoked') return 'это устройство отозвано: писать с него нельзя'
  if (chat.state === 'waiting') return 'ждём данные чата: нужен в сети тот, у кого чат уже есть'
  if (chat.state === 'joining') return 'входим в чат…'
  if (!chat.peerJoined) return 'собеседник ещё не вошёл'
  if (chat.moving) return 'ключ сменился, ждём новую переписку'
  if (chat.peerBehind) return 'собеседник ещё не получил новый ключ'
  return chat.peerProfile === null ? 'чат на двоих, шифруется' : presenceText(chat.peerProfile)
}

// Ключ чата словами: когда менялся и у всех ли новый
export function chatKeyState(chat: ChatInfo): string {
  if (chat.group !== null) {
    if (chat.moving) return 'Сменился, но новая переписка сюда ещё не пришла: для этого в сети нужен кто-нибудь из группы.'
    const when = chat.changedAt === null ? 'С создания группы не менялся.' : 'Сменён ' + formatDay(chat.changedAt) + ' в ' + formatTime(chat.changedAt) + '.'
    return when + ' Меняется сам, когда кто-то выходит, когда его исключают или когда он отзывает своё устройство.'
  }
  if (chat.moving) return 'Сменился, но новая переписка сюда ещё не пришла: для этого в сети нужен собеседник или другое ваше устройство.'
  if (chat.changedAt === null) return 'Им зашифрована переписка. С создания чата не менялся.'
  const when = 'Сменён ' + formatDay(chat.changedAt) + ' в ' + formatTime(chat.changedAt) + '.'
  return chat.peerBehind ? when + ' Собеседник новый ключ ещё не получил: получит сам, когда вы оба окажетесь в сети.' : when
}
