import { type ReactNode } from 'react'
import { formatSeen, formatSpan, shortAddress } from '@/shared/lib'
import { Badge, Card, Text } from '@/shared/ui'
import { isAccepted, revokeLabel, revokeSettled } from '../lib/state'
import { type DeviceInfo, type DeviceState } from '../model/types'
import s from './DeviceCard.module.css'

interface Props {
  device: DeviceInfo
  // Порог молчания, мс
  silentAfter: number
  // Что с устройством можно сделать: кнопки и формы под сведениями о нём
  children?: ReactNode
}

// Где отзыв ещё не доведён до конца, строка выделена: там устройство пока может читать
const tone = (state: DeviceState) => (revokeSettled(state) ? 'muted' : 'warning')

// Одно своё устройство: имя, когда было в сети, принято ли оно везде и как идёт его отзыв
export function DeviceCard({ device, silentAfter, children }: Props) {
  const accepted = isAccepted(device)
  const inChats = device.chats.filter((chat) => chat.state === 'active').length
  // В скольких чатах ключ сменился, а устройство нового ещё не получило
  const behind = device.chats.filter((chat) => chat.state === 'waiting').length

  return (
    <Card
      tone={device.silent ? 'warning' : 'default'}
      className={s.root}
      data-testid="device-item"
      data-device={device.device}
      data-current={device.current}
      data-silent={device.silent}
      data-account={device.account}
      data-accepted={accepted}
      data-revoke={device.revoke ?? 'none'}
    >
      <div className={s.head}>
        <Text as="span" weight="bold" className={s.name} data-testid="device-name">
          {device.name}
        </Text>
        {device.current && <Badge>это устройство</Badge>}
        {device.revoke === 'done' && <Badge tone="neutral">отозвано</Badge>}
        {device.revoke === 'pending' && <Badge tone="warning">отзыв ещё не во всех чатах</Badge>}
      </div>
      <Text as="div" tone="muted" className={s.line} data-testid="device-seen">
        {device.current ? 'в сети сейчас' : formatSeen(device.seen)} · ключ {device.device.slice(0, 8)}
      </Text>

      {device.silent && (
        <Text tone="warning" size="s" className={s.note} data-testid="device-silent">
          Не отмечалось в сети дольше {formatSpan(silentAfter)}. Пока оно числится в чатах, его голос нужен, чтобы
          закреплять порядок сообщений. Если устройство потеряно или заброшено, отзовите его: ключи сменятся, и новых
          сообщений на нём никто не прочтёт.
        </Text>
      )}

      {device.account === 'waiting' && (
        <Text tone="muted" className={s.line} data-testid="device-waiting">
          Нового ключа ещё не получило: список ваших устройств сменил ключ при отзыве. Получит само, когда окажется в сети
          вместе с другим вашим устройством.
        </Text>
      )}

      {device.revoke === null && device.account === 'active' && behind > 0 && (
        <Text tone="muted" className={s.line} data-testid="device-behind">
          Нового ключа чата ещё не получило, таких чатов: {behind}. Получит само, когда окажется в сети вместе с другим
          вашим устройством.
        </Text>
      )}

      {device.revoke === null && device.account !== 'waiting' && behind === 0 && !accepted && (
        <Text tone="muted" className={s.line} data-testid="device-joining">
          Подключается: {device.account === 'active' ? 'в списке устройств принято' : 'в список устройств ещё входит'}, в чатах
          принято в {inChats} из {device.chats.length}. Вход подтверждают остальные устройства каждого чата, когда бывают в
          сети.
        </Text>
      )}

      {device.revoke !== null && (
        <div className={s.status} data-testid="device-status" data-state={device.revoke}>
          {device.revoke === 'pending' && (
            <p>
              Ключи чатов меняются сами, но собеседник получает новый, только когда вы оба в сети. До этого он пишет прежним
              ключом, и отозванное устройство такое сообщение прочтёт. Ваших новых сообщений оно уже не прочтёт.
            </p>
          )}
          {device.chats.some((chat) => chat.group && chat.state === 'revoking') && (
            <p data-testid="device-groups">
              Ключ группы меняет тот, кто её ведёт: это случится, когда он окажется в сети. До этого новое в ней отозванное
              устройство ещё может прочесть.
            </p>
          )}
          <ul>
            <Text as="li" tone={tone(device.account)} size="s" data-testid="device-account" data-state={device.account}>
              Список моих устройств — {revokeLabel(device.account)}
            </Text>
            {device.chats.map((chat) => (
              <Text as="li" tone={tone(chat.state)} size="s" key={chat.id} data-testid="device-chat" data-state={chat.state}>
                {chat.group ? 'Группа «' + chat.name + '»' : 'Чат ' + (chat.peer === null ? 'без собеседника' : 'с ' + (chat.name || shortAddress(chat.peer)))} — {revokeLabel(chat.state)}
              </Text>
            ))}
          </ul>
        </div>
      )}

      {children}
    </Card>
  )
}
