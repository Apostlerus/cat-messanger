import { EmojiText } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { BellOffIcon, Counter, ListItem, ListItemAccent, ListItemIcon, PinIcon } from '@/shared/ui'
import { chatTitle } from '../lib/name'
import { notifyTitle } from '../lib/notify'
import { chatPreview, chatWhen, unreadLabel } from '../lib/summary'
import { type ChatInfo } from '../model/types'
import { ChatAvatar } from './ChatAvatar'
import { ChatListTitle } from './ChatListTitle'

interface Props {
  chat: ChatInfo
  selected: boolean
  // У чата есть тёзка в списке: рядом с именем дописывается адрес
  twin: boolean
  onSelect: (id: string) => void
  // Правая кнопка мыши: открыть меню чата в этой точке окна. Нет — меню нет
  onMenu?: (x: number, y: number) => void
  // Стоит «Не беспокоить»: новое не выделяется, остаётся только число
  quiet?: boolean
}

// Чат в списке: кружок, название со временем и последнее сообщение с числом непрочитанных.
// У закреплённого чата, пока непрочитанного нет, справа булавка. Есть новое — непрочитанное или приглашение
// в группу — имя жирнее, последнее сообщение не бледное, а на кружке конверт: так новое видно издалека.
// Чат, о котором человек просил не уведомлять, этим не выделяется, и число у него серое. «@» — в непрочитанном зовут его
export function ChatRow({ chat, selected, twin, onSelect, onMenu, quiet = false }: Props) {
  const line = chatPreview(chat)
  const title = chatTitle(chat)
  const fresh = !quiet && chat.waits > 0
  return (
    <ListItem
      selected={selected}
      hint={chat.peer ?? ''}
      data-testid="chat-item"
      data-chat-id={chat.id}
      data-state={chat.state}
      data-peer={chat.peer ?? ''}
      data-group={chat.group !== null}
      data-title={title}
      data-unread={chat.unread}
      data-pinned={chat.pinned !== null}
      data-notify={chat.notify}
      data-called={chat.called}
      data-fresh={fresh}
      fresh={fresh}
      onClick={() => onSelect(chat.id)}
      onContextMenu={
        onMenu === undefined
          ? undefined
          : (evt) => {
              evt.preventDefault()
              onMenu(evt.clientX, evt.clientY)
            }
      }
      leading={<ChatAvatar chat={chat} mail={fresh} />}
      title={<ChatListTitle chat={chat} twin={twin} testId="chat-item-title" twinTestId="chat-twin" />}
      aside={chatWhen(chat)}
      subtitle={
        <span data-testid="chat-preview">
          {line.author !== null && <ListItemAccent>{line.author}: </ListItemAccent>}
          <EmojiText text={line.text} />
        </span>
      }
      trailing={
        chat.state === 'invited' ? (
          <Counter data-testid="chat-asked" title={t('Вас зовут в группу')}>
            1
          </Counter>
        ) : chat.unread > 0 ? (
          <>
            {chat.called > 0 && (
              <Counter quiet={chat.notify === 'none'} data-testid="chat-called" title={t('Вас зовут')}>
                @
              </Counter>
            )}
            <Counter quiet={chat.notify !== 'all'} data-testid="chat-unread" title={t('Непрочитанные сообщения')}>
              {unreadLabel(chat.unread)}
            </Counter>
          </>
        ) : (
          <>
            {chat.notify !== 'all' && (
              <ListItemIcon data-testid="chat-quiet" title={notifyTitle(chat)}>
                <BellOffIcon size={16} />
              </ListItemIcon>
            )}
            {chat.pinned !== null && (
              <ListItemIcon data-testid="chat-pinned" title={t('Закреплён')}>
                <PinIcon size={16} />
              </ListItemIcon>
            )}
          </>
        )
      }
    />
  )
}
