import { t } from '@/shared/lang'
import { shortAddress } from '@/shared/lib'
import { GroupIcon, ListItemNote } from '@/shared/ui'
import { chatTitle } from '../lib/name'
import { isGroup } from '../lib/saved'
import { type ChatInfo } from '../model/types'
import s from './ChatListTitle.module.css'

interface Props {
  chat: ChatInfo
  // У чата есть тёзка в списке: рядом с именем дописывается адрес
  twin: boolean
  // Метки для проверок: у названия и у дописанного адреса
  testId?: string
  twinTestId?: string
}

// Название чата в строке списка: значок группы, имя и, если в списке есть тёзка, короткий адрес.
// Так чат подписан и в списке чатов, и у найденного поиском сообщения
export function ChatListTitle({ chat, twin, testId, twinTestId }: Props) {
  return (
    <span data-testid={testId}>
      {isGroup(chat) && (
        <span className={s.group} title={t('Группа')}>
          <GroupIcon size={16} />
        </span>
      )}
      {chatTitle(chat)}
      {chat.peer !== null && twin && <ListItemNote data-testid={twinTestId}> · {shortAddress(chat.peer)}</ListItemNote>}
    </span>
  )
}
