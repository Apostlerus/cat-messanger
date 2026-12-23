import { chatTitle, inTabByFlag, inTabByHand, MAX_TABS, saveTab, type ChatInfo, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { Button, CheckItem, Dialog, DialogActions, ErrorText, Text } from '@/shared/ui'
import s from './TabsDialog.module.css'

interface Props {
  chat: ChatInfo
  layout: TabLayout | null
  onClose: () => void
  // Новая вкладка — в окне вкладок
  onNew: () => void
}

// В какие свои вкладки положить чат: отметка сразу сохраняется и уходит на все свои устройства.
// Чат, который во вкладке галочкой («все группы»), отмечен и не снимается: убрать его можно, только сняв галочку
export function ChatTabsDialog({ chat, layout, onClose, onNew }: Props) {
  const { busy, error, run } = useAction()
  const key = chat.key
  const tabs = layout === null ? [] : layout.tabs
  return (
    <Dialog title={t('Вкладки чата «{chatTitle}»', { chatTitle: chatTitle(chat) })} onClose={onClose}>
      {tabs.length === 0 && (
        <Text tone="muted" data-testid="chat-tabs-none">
          {t('Своих вкладок пока нет.')}
        </Text>
      )}
      <div className={s.flags} data-testid="chat-tabs" data-chat-id={chat.id}>
        {key !== null &&
          tabs.map((tab) => {
            const byFlag = inTabByFlag(chat, tab)
            const checked = byFlag || inTabByHand(chat, tab)
            return (
              <CheckItem
                key={tab.id}
                data-testid="chat-tab-pick"
                data-tab={tab.id}
                label={tab.name}
                hint={byFlag ? (chat.group === null ? t('Во вкладке все чаты на двоих') : t('Во вкладке все группы')) : tab.unread ? t('Только когда есть новое') : undefined}
                checked={checked}
                disabled={busy || byFlag}
                onChange={(on) => run(() => saveTab({ ...tab, chats: on ? [...tab.chats, key] : tab.chats.filter((one) => one !== key) }))}
              />
            )
          })}
      </div>
      {tabs.length > 0 && !tabs.some((tab) => inTabByFlag(chat, tab) || inTabByHand(chat, tab)) && (
        <Text tone="muted" data-testid="chat-tabs-nowhere">
          {t('Чата нет ни в одной из ваших вкладок. Он есть во вкладке «Все».')}
        </Text>
      )}
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" disabled={tabs.length >= MAX_TABS} data-testid="chat-tabs-new" onClick={onNew}>
          {t('Новая вкладка')}
        </Button>
        <Button data-testid="chat-tabs-done" onClick={onClose}>
          {t('Готово')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
