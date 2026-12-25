import { inTabByFlag, inTabByHand, MAX_TABS, saveTab, type ChatInfo, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { CheckRow, ErrorText, MenuRow, Text } from '~/shared/ui'

interface Props {
  chat: ChatInfo
  layout: TabLayout
  // Новая вкладка — на своём экране
  onNew: () => void
}

// В какие свои вкладки положить чат: отметка сразу сохраняется и уходит на все свои устройства.
// Чат, который во вкладке галочкой («все группы»), отмечен и не снимается: убрать его можно, только сняв галочку
export function ChatTabs({ chat, layout, onNew }: Props) {
  const { busy, error, run } = useAction()
  const { key } = chat
  const { tabs } = layout
  return (
    <>
      {tabs.length === 0 && (
        <Text tone="muted" testID="chat-tabs-none">
          {t('Своих вкладок пока нет.')}
        </Text>
      )}
      {key !== null &&
        tabs.map((tab) => {
          const byFlag = inTabByFlag(chat, tab)
          return (
            <CheckRow
              key={tab.id}
              testID="chat-tab-pick"
              label={tab.name}
              hint={byFlag ? (chat.group === null ? t('Во вкладке все чаты на двоих') : t('Во вкладке все группы')) : tab.unread ? t('Только когда есть новое') : undefined}
              checked={byFlag || inTabByHand(chat, tab)}
              disabled={byFlag}
              // Прошлая отметка ещё сохраняется: вторая поверх неё ушла бы со старым списком чатов
              onChange={(on) => !busy && run(() => saveTab({ ...tab, chats: on ? [...tab.chats, key] : tab.chats.filter((one) => one !== key) }))}
            />
          )
        })}
      {tabs.length > 0 && !tabs.some((tab) => inTabByFlag(chat, tab) || inTabByHand(chat, tab)) && (
        <Text size="s" tone="muted" testID="chat-tabs-nowhere">
          {t('Чата нет ни в одной из ваших вкладок. Он есть во вкладке «Все».')}
        </Text>
      )}
      <MenuRow icon="NewTab" label={t('Новая вкладка…')} disabled={tabs.length >= MAX_TABS} testID="chat-tabs-new" onPress={onNew} />
      {error !== null && <ErrorText testID="chat-tabs-error">{error}</ErrorText>}
    </>
  )
}
