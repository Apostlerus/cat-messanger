import { useState } from 'react'
import { canEraseIn, chatKnown, chatTitle, isGroup, isSaved, leaveTab, markChatRead, NOTIFY_HINT, notifyLevel, notifyOptions, pinChat, saveTab, setChatNotify, type ChatInfo, type CustomTab, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ChatTabs, PartingQuestion } from '~/features/chat-tabs'
import { EraseQuestion, LeaveQuestion } from '~/features/manage-group'
import { Button, ErrorText, MenuRow, OptionRow, Sheet, Text } from '~/shared/ui'

interface Props {
  chat: ChatInfo
  // Можно ли писать в чат с этого устройства: выйти из группы может только тот, кто в ней пишет
  canWrite: boolean
  // Своя вкладка, в которой открыли меню: чат можно из неё убрать. null — вкладка готовая или идёт поиск
  tab: CustomTab | null
  layout: TabLayout | null
  onInfo: () => void
  // Завести новую вкладку с этим чатом
  onNewTab: (key: string) => void
  onClose: () => void
}

// Меню чата по долгому нажатию, порядок тот же, что на компьютере: частое вверху. «Выйти из группы» и «Удалить группу»
// спрашивают «точно?» здесь же, в той же панели; в ней же выбирают, о чём уведомлять и в какие вкладки положить чат
export function ChatMenu({ chat, canWrite, tab, layout, onInfo, onNewTab, onClose }: Props) {
  const [ask, setAsk] = useState<'leave' | 'erase' | 'notify' | 'tabs' | 'untab' | null>(null)
  const { busy, error, run } = useAction()
  const { key } = chat
  // Убрать из вкладки: сразу, а если об этом надо предупредить — спросив. Строка — почему нельзя
  const parting = tab === null ? null : leaveTab(chat, tab, layout)
  if (ask === 'tabs' && layout !== null && key !== null) {
    return (
      <Sheet
        title={t('Вкладки чата «{chatTitle}»', { chatTitle: chatTitle(chat) })}
        onClose={onClose}
        testID="chat-tabs"
        footer={
          <Button block testID="chat-tabs-done" onPress={onClose}>
            {t('Готово')}
          </Button>
        }
      >
        <ChatTabs
          chat={chat}
          layout={layout}
          onNew={() => {
            onClose()
            onNewTab(key)
          }}
        />
      </Sheet>
    )
  }
  if (ask === 'untab') {
    return (
      <Sheet title={t('Убрать чат из вкладки?')} onClose={onClose} testID="chat-untab">
        {parting !== null && typeof parting !== 'string' && <PartingQuestion chat={chat} parting={parting} onClose={onClose} />}
      </Sheet>
    )
  }
  if (ask === 'notify') {
    return (
      <Sheet title={t('Уведомления: {chatTitle}', { chatTitle: chatTitle(chat) })} onClose={onClose} testID="chat-notify">
        {notifyOptions(chat).map(({ level, title, hint }) => (
          <OptionRow
            key={level}
            icon={level === 'none' ? 'BellOff' : 'Bell'}
            label={title}
            note={hint}
            selected={level === chat.notify}
            disabled={busy}
            testID={'notify-' + level}
            onPress={() => (level === chat.notify ? onClose() : run(() => setChatNotify(chat.id, level), onClose))}
          />
        ))}
        <Text size="s" tone="muted">
          {NOTIFY_HINT}
        </Text>
        {error !== null && <ErrorText>{error}</ErrorText>}
      </Sheet>
    )
  }
  if (ask !== null) {
    return (
      <Sheet title={chatTitle(chat)} onClose={onClose} testID="chat-menu">
        {ask === 'leave' ? <LeaveQuestion chat={chat} onLeft={onClose} onCancel={onClose} /> : <EraseQuestion chat={chat} onErased={onClose} onCancel={onClose} />}
      </Sheet>
    )
  }
  const warn = parting !== null && typeof parting !== 'string' && (parting.last || parting.opens)
  return (
    <Sheet title={chatTitle(chat)} onClose={onClose} testID="chat-menu">
      {chat.unread > 0 && (
        <MenuRow icon="DoubleCheck" label={t('Отметить прочитанным')} note={t('Только на этом устройстве')} disabled={busy} testID="chat-menu-read" onPress={() => run(() => markChatRead(chat.id), onClose)} />
      )}
      {(isGroup(chat) || chat.peer !== null) && (
        <MenuRow
          icon={chat.pinned !== null ? 'Unpin' : 'Pin'}
          label={chat.pinned !== null ? t('Открепить') : t('Закрепить вверху')}
          note={t('На всех ваших устройствах')}
          disabled={busy}
          testID="chat-menu-pin"
          onPress={() => run(() => pinChat(chat.id, chat.pinned === null), onClose)}
        />
      )}
      {!isSaved(chat) && (isGroup(chat) || chat.peer !== null) && (
        <MenuRow icon={chat.notify === 'all' ? 'Bell' : 'BellOff'} label={t('Уведомления…')} note={notifyLevel(chat)} testID="chat-menu-notify" onPress={() => setAsk('notify')} />
      )}
      {key !== null && layout !== null && <MenuRow icon="Tabs" label={t('Во вкладку…')} note={t('Свои вкладки над списком чатов')} testID="chat-menu-tabs" onPress={() => setAsk('tabs')} />}
      {parting !== null && (
        <MenuRow
          icon="Close"
          label={warn ? t('Убрать из вкладки…') : t('Убрать из вкладки')}
          note={typeof parting === 'string' ? parting : undefined}
          disabled={busy || typeof parting === 'string'}
          testID="chat-menu-untab"
          onPress={() => (warn ? setAsk('untab') : typeof parting !== 'string' && run(() => saveTab(parting.rest), onClose))}
        />
      )}
      {!isSaved(chat) && (
        <MenuRow
          icon="Info"
          label={isGroup(chat) ? t('Сведения о группе') : t('Сведения о собеседнике')}
          disabled={!chatKnown(chat)}
          testID="chat-menu-info"
          onPress={() => {
            onClose()
            onInfo()
          }}
        />
      )}
      {isGroup(chat) && canWrite && <MenuRow icon="Leave" tone="danger" label={t('Выйти из группы…')} testID="chat-menu-leave" onPress={() => setAsk('leave')} />}
      {canEraseIn(chat) && <MenuRow icon="Trash" tone="danger" label={t('Удалить группу…')} testID="chat-menu-erase" onPress={() => setAsk('erase')} />}
      {error !== null && <ErrorText>{error}</ErrorText>}
    </Sheet>
  )
}
