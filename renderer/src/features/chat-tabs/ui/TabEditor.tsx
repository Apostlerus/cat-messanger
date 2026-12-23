import { useState, type FormEvent } from 'react'
import { ChatAvatar, chatTitle, inTabByFlag, MAX_TAB_NAME, saveTab, twinFinder, type ChatInfo, type CustomTab } from '@/entities/chat'
import { t } from '@/shared/lang'
import { shortAddress, useAction } from '@/shared/lib'
import { Button, CheckItem, DialogActions, ErrorText, Field, Input, Text } from '@/shared/ui'
import { RemoveTabDialog } from './RemoveTabDialog'
import s from './TabsDialog.module.css'

interface Props {
  chats: ChatInfo[]
  // Какую вкладку править; null — новая
  tab: CustomTab | null
  onSaved: (id: string) => void
  onRemoved: () => void
  // Открыть окно со всеми вкладками
  onList: () => void
}

// Своя вкладка: имя, галочки и чаты, отмеченные вручную. Вкладка дойдёт до всех своих устройств
export function TabEditor({ chats, tab, onSaved, onRemoved, onList }: Props) {
  const [name, setName] = useState(tab === null ? '' : tab.name)
  const [personal, setPersonal] = useState(tab !== null && tab.personal)
  const [groups, setGroups] = useState(tab !== null && tab.groups)
  const [unread, setUnread] = useState(tab !== null && tab.unread)
  const [picked, setPicked] = useState<string[]>(tab === null ? [] : tab.chats)
  const [removing, setRemoving] = useState<CustomTab | null>(null) // о какой вкладке спрашиваем «удалить?»
  const { busy, error, run } = useAction()
  const twin = twinFinder(chats)
  const nothing = picked.length === 0 && !personal && !groups && !unread

  const submit = (evt: FormEvent) => {
    evt.preventDefault()
    run(() => saveTab({ id: tab === null ? null : tab.id, name, chats: picked, personal, groups, unread }), onSaved)
  }

  return (
    <>
      <form onSubmit={submit} data-testid="tab-editor" data-tab-id={tab === null ? 'new' : tab.id}>
        <Field label={t('Название')} htmlFor="tab-name">
          <Input
            block
            autoFocus
            id="tab-name"
            data-testid="tab-name"
            value={name}
            maxLength={MAX_TAB_NAME}
            placeholder={t('Например, Работа')}
            onChange={(evt) => setName(evt.target.value)}
          />
        </Field>
        <Field label={t('Что во вкладке')}>
          <div className={s.flags}>
            <CheckItem label={t('Все чаты на двоих')} checked={personal} data-testid="tab-personal" onChange={setPersonal} />
            <CheckItem label={t('Все группы')} checked={groups} data-testid="tab-groups" onChange={setGroups} />
            <CheckItem
              label={t('Только непрочитанные')}
              hint={t('Чат пропадает из вкладки, когда в нём всё прочитано')}
              checked={unread}
              data-testid="tab-unread"
              onChange={setUnread}
            />
          </div>
        </Field>
        <Field label={t('И эти чаты')}>
          <div className={s.chats}>
            {chats.map((chat) => {
              const key = chat.key
              const checked = key !== null && picked.includes(key)
              // Чат уже во вкладке галочкой: отмечать его ещё и вручную незачем, но можно
              const byFlag = inTabByFlag(chat, { personal, groups })
              return (
                <CheckItem
                  key={chat.id}
                  data-testid="tab-chat"
                  data-chat-id={chat.id}
                  leading={<ChatAvatar chat={chat} size={32} />}
                  label={chatTitle(chat)}
                  hint={key === null ? t('Собеседник ещё не вошёл в чат') : byFlag ? t('Уже во вкладке галочкой') : twin(chat) && chat.peer !== null ? shortAddress(chat.peer) : undefined}
                  checked={checked || (byFlag && key !== null)}
                  disabled={key === null || byFlag}
                  onChange={(value) => key !== null && setPicked(value ? [...picked, key] : picked.filter((one) => one !== key))}
                />
              )
            })}
          </div>
        </Field>
        {nothing && (
          <Text tone="muted" data-testid="tab-nothing">
            {t('Ничего не выбрано — вкладка будет пустой. Чаты можно добавить потом.')}
          </Text>
        )}
        <Text tone="muted">{t('Вкладка появится на всех ваших устройствах. Собеседники её не видят.')}</Text>
        {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
        <DialogActions className={s.actions}>
          {tab !== null && (
            <Button variant="dangerOutline" disabled={busy} data-testid="tab-remove" onClick={() => setRemoving(tab)}>
              {t('Удалить вкладку…')}
            </Button>
          )}
          <Button variant="soft" data-testid="tab-list" onClick={onList}>
            {t('Все вкладки…')}
          </Button>
          <Button type="submit" data-testid="tab-save" disabled={busy || name.trim() === ''}>
            {tab === null ? t('Создать вкладку') : t('Сохранить')}
          </Button>
        </DialogActions>
      </form>
      {removing !== null && <RemoveTabDialog tab={removing} onClose={() => setRemoving(null)} onRemoved={onRemoved} />}
    </>
  )
}
