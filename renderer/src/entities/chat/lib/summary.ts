import { isOwnSticker, spoken, t } from '@/shared/lang'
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
// Стикер: тот же кот, что и у встроенных
const STICKER = '\u{1F431}'

// Строка под названием чата: последнее сообщение или то, чего чат ждёт.
// author — чьё последнее сообщение: «Вы», а в группе ещё и имя участника. null — подписывать нечего
export function chatPreview(chat: ChatInfo): { author: string | null; text: string } {
  const { group, last } = chat
  if (group !== null && chat.state === 'invited') {
    return { author: null, text: group.by === null ? t('Вас зовут в группу') : t('{name} зовёт вас в группу', { name: personName(group.by) }) }
  }
  if (last !== null) {
    if (group !== null && last.event !== null) return { author: null, text: eventText(last.event, last.author, group.people) }
    // У картинки и файла показываем подпись, а без подписи — слово «Картинка» или имя файла. У голосового и своего
    // стикера — слово
    const text = last.voice
      ? t('{voice} Голосовое сообщение', { voice: VOICE })
      : last.file !== null
        ? FILE + ' ' + (last.text || last.file)
        : last.image
          ? isOwnSticker(last.text, true)
            ? STICKER + ' ' + t('Стикер')
            : PICTURE + ' ' + (last.text || t('Картинка'))
          : spoken(last.text)
    // «Сохранённые» пишет только сам человек: подписывать его незачем
    if (isSaved(chat)) return { author: null, text }
    const author = group === null ? null : personOf(group.people, last.author)
    return { author: last.mine ? t('Вы') : author === null ? null : personName(author), text }
  }
  if (isSaved(chat) && chat.state === 'ready') return { author: null, text: SAVED_HINT }
  if (group !== null) return { author: null, text: groupStatus(chat, group) }
  if (chat.state === 'waiting') return { author: null, text: t('Ждём данные чата: никого из него нет в сети') }
  if (chat.state === 'joining') return { author: null, text: t('Входим в чат') }
  if (chat.state === 'revoked') return { author: null, text: t('Устройство отозвано') }
  return { author: null, text: chat.peerJoined ? t('Сообщений пока нет') : t('Собеседник ещё не вошёл') }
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
  if (group.saved && chat.state === 'ready' && !group.outdated) return chat.moving ? t('ключ сменился, ждём записи с другого вашего устройства') : t('видно только на ваших устройствах')
  if (group.saved && chat.state === 'waiting') return t('ждём записи: нужно в сети другое ваше устройство')
  if (chat.state === 'invited') return t('вас зовут в группу')
  if (chat.state === 'left') return t('вы вышли из этой группы')
  if (chat.state === 'removed') return t('вас исключили из этой группы')
  if (chat.state === 'revoked') return t('это устройство отозвано: писать с него нельзя')
  if (chat.state === 'waiting') return group.agreed ? t('ждём ключ группы: нужен в сети тот, кто вас позвал') : t('ждём данные группы: нужен в сети кто-нибудь из неё')
  if (chat.state === 'joining') return t('входим в группу…')
  if (group.outdated) return t('группу ведут в новой версии Kot: обновите приложение')
  if (chat.moving) return t('ключ сменился, ждём новую переписку')
  return t('{people}, шифруется', { people: formatPeople(group.people.filter((person) => person.member).length) })
}

// Состояние чата словами: строка под названием в шапке
export function chatStatus(chat: ChatInfo): string {
  if (chat.group !== null) return groupStatus(chat, chat.group)
  if (chat.state === 'revoked') return t('это устройство отозвано: писать с него нельзя')
  if (chat.state === 'waiting') return t('ждём данные чата: нужен в сети тот, у кого чат уже есть')
  if (chat.state === 'joining') return t('входим в чат…')
  if (!chat.peerJoined) return t('собеседник ещё не вошёл')
  if (chat.moving) return t('ключ сменился, ждём новую переписку')
  if (chat.peerBehind) return t('собеседник ещё не получил новый ключ')
  return chat.peerProfile === null ? t('чат на двоих, шифруется') : presenceText(chat.peerProfile)
}

// Ключ чата словами: когда менялся и у всех ли новый
export function chatKeyState(chat: ChatInfo): string {
  if (chat.group !== null) {
    if (chat.moving) return t('Сменился, но новая переписка сюда ещё не пришла: для этого в сети нужен кто-нибудь из группы.')
    const when = chat.changedAt === null ? t('С создания группы не менялся.') : t('Сменён {day} в {time}.', { day: formatDay(chat.changedAt), time: formatTime(chat.changedAt) })
    return t('{when} Меняется сам, когда кто-то выходит, когда его исключают или когда он отзывает своё устройство.', { when })
  }
  if (chat.moving) return t('Сменился, но новая переписка сюда ещё не пришла: для этого в сети нужен собеседник или другое ваше устройство.')
  if (chat.changedAt === null) return t('Им зашифрована переписка. С создания чата не менялся.')
  const when = t('Сменён {day} в {time}.', { day: formatDay(chat.changedAt), time: formatTime(chat.changedAt) })
  return chat.peerBehind ? t('{when} Собеседник новый ключ ещё не получил: получит сам, когда вы оба окажетесь в сети.', { when }) : when
}
