import { type ReactNode } from 'react'
import { t } from '@/shared/lang'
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
        {device.current && <Badge>{t('это устройство')}</Badge>}
        {device.revoke === 'done' && <Badge tone="neutral">{t('отозвано')}</Badge>}
        {device.revoke === 'pending' && <Badge tone="warning">{t('отзыв ещё не во всех чатах')}</Badge>}
      </div>
      <Text as="div" tone="muted" className={s.line} data-testid="device-seen">
        {t('{seen} · ключ {key}', { seen: device.current ? t('в сети сейчас') : formatSeen(device.seen), key: device.device.slice(0, 8) })}
      </Text>

      {device.silent && (
        <Text tone="warning" size="s" className={s.note} data-testid="device-silent">
          {t('Не отмечалось в сети дольше {span}. Пока оно числится в чатах, его голос нужен, чтобы закреплять порядок сообщений. Если устройство потеряно или заброшено, отзовите его: ключи сменятся, и новых сообщений на нём никто не прочтёт.', { span: formatSpan(silentAfter) })}
        </Text>
      )}

      {device.account === 'waiting' && (
        <Text tone="muted" className={s.line} data-testid="device-waiting">
          {t('Нового ключа ещё не получило: список ваших устройств сменил ключ при отзыве. Получит само, когда окажется в сети вместе с другим вашим устройством.')}
        </Text>
      )}

      {device.revoke === null && device.account === 'active' && behind > 0 && (
        <Text tone="muted" className={s.line} data-testid="device-behind">
          {t('Нового ключа чата ещё не получило, таких чатов: {behind}. Получит само, когда окажется в сети вместе с другим вашим устройством.', { behind })}
        </Text>
      )}

      {device.revoke === null && device.account !== 'waiting' && behind === 0 && !accepted && (
        <Text tone="muted" className={s.line} data-testid="device-joining">
          {t('Подключается: {list}, в чатах принято в {inChats} из {total}. Вход подтверждают остальные устройства каждого чата, когда бывают в сети.', { list: device.account === 'active' ? t('в списке устройств принято') : t('в список устройств ещё входит'), inChats, total: device.chats.length })}
        </Text>
      )}

      {device.revoke !== null && (
        <div className={s.status} data-testid="device-status" data-state={device.revoke}>
          {device.revoke === 'pending' && (
            <p>
              {t('Ключи чатов меняются сами, но собеседник получает новый, только когда вы оба в сети. До этого он пишет прежним ключом, и отозванное устройство такое сообщение прочтёт. Ваших новых сообщений оно уже не прочтёт.')}
            </p>
          )}
          {device.chats.some((chat) => chat.group && chat.state === 'revoking') && (
            <p data-testid="device-groups">
              {t('Ключ группы меняет тот, кто её ведёт: это случится, когда он окажется в сети. До этого новое в ней отозванное устройство ещё может прочесть.')}
            </p>
          )}
          <ul>
            <Text as="li" tone={tone(device.account)} size="s" data-testid="device-account" data-state={device.account}>
              {t('Список моих устройств — {revokeLabel}', { revokeLabel: revokeLabel(device.account) })}
            </Text>
            {device.chats.map((chat) => (
              <Text as="li" tone={tone(chat.state)} size="s" key={chat.id} data-testid="device-chat" data-state={chat.state}>
                {chat.group ? t('Группа «{name}»', { name: chat.name }) : t('Чат {with}', { with: chat.peer === null ? t('без собеседника') : t('с {name}', { name: chat.name || shortAddress(chat.peer) }) })} — {revokeLabel(chat.state)}
              </Text>
            ))}
          </ul>
        </div>
      )}

      {children}
    </Card>
  )
}
