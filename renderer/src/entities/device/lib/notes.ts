// Что сказать человеку о его устройствах. Слова одни для компьютера и телефона, вид у каждого свой
import { t } from '@/shared/lang'
import { formatSpan, shortAddress } from '@/shared/lib'
import { type DeviceInfo, type DeviceList, type DeviceState } from '../model/types'
import { isAccepted, revokeLabel } from './state'

export interface DeviceNote {
  kind: 'silent' | 'waiting' | 'behind' | 'joining' | 'quiet' | 'moving'
  text: string
}

// О списке целиком: почему сведениям в нём сейчас не стоит верить до конца
export function listNotes(list: DeviceList): DeviceNote[] {
  const notes: DeviceNote[] = []
  if (list.quiet) notes.push({ kind: 'quiet', text: t('Это устройство само давно не включали: сведения о других могли устареть. О молчании других оно напомнит, когда побудет в сети.') })
  if (!list.accountReady) notes.push({ kind: 'waiting', text: t('Списка устройств здесь пока нет: это устройство ещё не получило его от другого вашего устройства. Он придёт, когда оба окажутся в сети. До этого подключать и отзывать устройства отсюда нельзя.') })
  if (list.moving) notes.push({ kind: 'moving', text: t('С другого вашего устройства сделали отзыв, и ключ этого списка сменился. Новый список придёт, когда то устройство окажется в сети. До этого здесь показан прежний, и менять в нём ничего нельзя.') })
  return notes
}

// Об одном устройстве: молчит, ждёт нового ключа, ещё подключается
export function deviceNotes(device: DeviceInfo, silentAfter: number): DeviceNote[] {
  const inChats = device.chats.filter((chat) => chat.state === 'active').length
  // В скольких чатах ключ сменился, а устройство нового ещё не получило
  const behind = device.chats.filter((chat) => chat.state === 'waiting').length
  const notes: DeviceNote[] = []
  if (device.silent) {
    notes.push({
      kind: 'silent',
      text: t('Не отмечалось в сети дольше {span}. Пока оно числится в чатах, его голос нужен, чтобы закреплять порядок сообщений. Если устройство потеряно или заброшено, отзовите его: ключи сменятся, и новых сообщений на нём никто не прочтёт.', { span: formatSpan(silentAfter) })
    })
  }
  if (device.account === 'waiting') {
    notes.push({ kind: 'waiting', text: t('Нового ключа ещё не получило: список ваших устройств сменил ключ при отзыве. Получит само, когда окажется в сети вместе с другим вашим устройством.') })
  }
  if (device.revoke === null && device.account === 'active' && behind > 0) {
    notes.push({ kind: 'behind', text: t('Нового ключа чата ещё не получило, таких чатов: {behind}. Получит само, когда окажется в сети вместе с другим вашим устройством.', { behind }) })
  }
  if (device.revoke === null && device.account !== 'waiting' && behind === 0 && !isAccepted(device)) {
    notes.push({
      kind: 'joining',
      text: t('Подключается: {list}, в чатах принято в {inChats} из {total}. Вход подтверждают остальные устройства каждого чата, когда бывают в сети.', { list: device.account === 'active' ? t('в списке устройств принято') : t('в список устройств ещё входит'), inChats, total: device.chats.length })
    })
  }
  return notes
}

// Почему отозванное устройство местами ещё читает новое
export function revokeNotes(device: DeviceInfo): { kind: 'pending' | 'groups'; text: string }[] {
  const notes: { kind: 'pending' | 'groups'; text: string }[] = []
  if (device.revoke === 'pending') {
    notes.push({ kind: 'pending', text: t('Ключи чатов меняются сами, но собеседник получает новый, только когда вы оба в сети. До этого он пишет прежним ключом, и отозванное устройство такое сообщение прочтёт. Ваших новых сообщений оно уже не прочтёт.') })
  }
  if (device.chats.some((chat) => chat.group && chat.state === 'revoking')) {
    notes.push({ kind: 'groups', text: t('Ключ группы меняет тот, кто её ведёт: это случится, когда он окажется в сети. До этого новое в ней отозванное устройство ещё может прочесть.') })
  }
  return notes
}

// Как идёт отзыв: список устройств и каждый чат. id — чата; null — это список устройств
export const revokeSteps = (device: DeviceInfo): { id: string | null; state: DeviceState; text: string }[] => [
  { id: null, state: device.account, text: t('Список моих устройств — {revokeLabel}', { revokeLabel: revokeLabel(device.account) }) },
  ...device.chats.map((chat) => ({
    id: chat.id,
    state: chat.state,
    text: (chat.group ? t('Группа «{name}»', { name: chat.name }) : t('Чат {with}', { with: chat.peer === null ? t('без собеседника') : t('с {name}', { name: chat.name || shortAddress(chat.peer) }) })) + ' — ' + revokeLabel(chat.state)
  }))
]

// Напоминание о своих устройствах, которые давно молчат: строка и что с ними делать. null — напоминать не о чем
export function silentReminder(silent: DeviceInfo[]): { line: string; why: string } | null {
  if (silent.length === 0) return null
  const names = silent.map((device) => t('«{title}»', { title: device.name })).join(', ')
  return {
    line: t('Давно не в сети: {names}', { names }),
    why:
      silent.length === 1
        ? t('Ваше устройство {names} давно не выходило на связь. Если оно потеряно или заброшено, отзовите его, пока это ещё можно подтвердить.', { names })
        : t('Ваши устройства {names} давно не выходили на связь. Если оно потеряно или заброшено, отзовите его, пока это ещё можно подтвердить.', { names })
  }
}
