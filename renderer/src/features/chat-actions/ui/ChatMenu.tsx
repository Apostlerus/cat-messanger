import { canEraseIn, chatKnown, isGroup, isSaved, leaveTab, markChatRead, notifyLevel, pinChat, saveTab, type ChatInfo, type CustomTab, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { BellIcon, BellOffIcon, CameraIcon, CloseIcon, ContextMenu, DoubleCheckIcon, ErrorText, InfoIcon, LeaveIcon, MenuItem, PhoneIcon, PinIcon, TabsIcon, TrashIcon, UnpinIcon } from '@/shared/ui'
import s from './ChatMenu.module.css'

// Что из меню делает не само меню: позвонить, позвонить с видео, показать сведения, спросить «Выйти из группы?»
// и «Удалить группу?» — это открытый чат; выбрать вкладки чата (tabs), спросить «Убрать из вкладки?» (untab) и выбрать, о чём уведомлять (notify), — список чатов
export type ChatAction = 'call' | 'video' | 'info' | 'leave' | 'erase' | 'tabs' | 'untab' | 'notify'

interface Props {
  chat: ChatInfo
  // Своя вкладка, в которой открыли меню: чат можно из неё убрать. null — вкладка готовая или идёт поиск
  tab: CustomTab | null
  layout: TabLayout | null
  // Где открыть меню: точка в окне
  x: number
  y: number
  // Можно ли сейчас позвонить (canCallIn) и писать в чат (canWriteIn)
  canCall: boolean
  canWrite: boolean
  // Звонок, сведения, выход и удаление делает сам чат: он откроется и сделает это, как из своей шапки
  onAction: (action: ChatAction) => void
  onClose: () => void
}

// Меню чата по правой кнопке мыши. Закрепить и «прочитано» меню делает само, остальное — открытый чат.
// Сверху то, за чем меню открывают из списка: прочитать, закрепить, приглушить, разложить по вкладкам. Звонки ниже:
// они есть и в шапке чата. У группы звонок только голосом, как и в шапке; видео включают уже в звонке
export function ChatMenu({ chat, tab, layout, x, y, canCall, canWrite, onAction, onClose }: Props) {
  const { busy, error, run } = useAction()
  const group = isGroup(chat)
  // «Сохранённые»: звонить некому, смотреть сведения не о ком, а в списке они и так первые
  const saved = isSaved(chat)
  // Ключ для закрепления — собеседник; пока он неизвестен, закреплять нечего
  const pinnable = group || chat.peer !== null
  // Убрать из вкладки: сразу, а если об этом надо предупредить — спросив. Строка — почему нельзя
  const parting = tab === null ? null : leaveTab(chat, tab, layout)
  const warn = parting !== null && typeof parting !== 'string' && (parting.last || parting.opens)
  const act = (action: ChatAction) => () => {
    onClose()
    onAction(action)
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose} data-testid="chat-menu" data-chat-id={chat.id}>
      {chat.unread > 0 && (
        <MenuItem
          icon={<DoubleCheckIcon size={24} />}
          label={t('Отметить прочитанным')}
          title={t('Только на этом устройстве')}
          disabled={busy}
          data-testid="chat-menu-read"
          onClick={() => run(() => markChatRead(chat.id), onClose)}
        />
      )}
      {pinnable && (
        <MenuItem
          icon={chat.pinned !== null ? <UnpinIcon /> : <PinIcon />}
          label={chat.pinned !== null ? t('Открепить') : t('Закрепить вверху')}
          title={t('На всех ваших устройствах')}
          disabled={busy}
          data-testid="chat-menu-pin"
          onClick={() => run(() => pinChat(chat.id, chat.pinned === null), onClose)}
        />
      )}
      {chat.key !== null && !saved && (
        <MenuItem icon={chat.notify === 'all' ? <BellIcon /> : <BellOffIcon />} label={t('Уведомления…')} hint={notifyLevel(chat)} data-testid="chat-menu-notify" onClick={act('notify')} />
      )}
      {chat.key !== null && <MenuItem icon={<TabsIcon />} label={t('Во вкладку…')} title={t('Свои вкладки над списком чатов')} data-testid="chat-menu-tabs" onClick={act('tabs')} />}
      {parting !== null && (
        <MenuItem
          icon={<CloseIcon />}
          label={warn ? t('Убрать из вкладки…') : t('Убрать из вкладки')}
          title={typeof parting === 'string' ? parting : undefined}
          disabled={busy || typeof parting === 'string'}
          data-testid="chat-menu-untab"
          onClick={warn ? act('untab') : () => typeof parting !== 'string' && run(() => saveTab(parting.rest), onClose)}
        />
      )}
      {!saved && (
        <MenuItem
          icon={<InfoIcon />}
          label={group ? t('Сведения о группе') : t('Сведения о собеседнике')}
          disabled={!chatKnown(chat)}
          data-testid="chat-menu-info"
          onClick={act('info')}
        />
      )}
      {!saved && <MenuItem icon={<PhoneIcon />} label={t('Позвонить')} disabled={!canCall} data-testid="chat-menu-call" onClick={act('call')} />}
      {!group && !saved && <MenuItem icon={<CameraIcon />} label={t('Видеозвонок')} disabled={!canCall} data-testid="chat-menu-video" onClick={act('video')} />}
      {group && canWrite && <MenuItem icon={<LeaveIcon />} tone="danger" label={t('Выйти из группы…')} data-testid="chat-menu-leave" onClick={act('leave')} />}
      {canEraseIn(chat) && <MenuItem icon={<TrashIcon />} tone="danger" label={t('Удалить группу…')} data-testid="chat-menu-erase" onClick={act('erase')} />}
      {error !== null && (
        <ErrorText className={s.error} data-testid="chat-menu-error">
          {error}
        </ErrorText>
      )}
    </ContextMenu>
  )
}
