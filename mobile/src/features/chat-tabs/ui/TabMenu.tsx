import { useState } from 'react'
import { arrangeTabs, MAX_TABS, TAB_ALL, type TabEntry, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ErrorText, MenuRow, Sheet } from '~/shared/ui'
import { RemoveTab } from './RemoveTab'

interface Props {
  entry: TabEntry
  layout: TabLayout
  // Правка этой вкладки или новой (null) и список всех — на своих экранах
  onEdit: (id: string | null) => void
  onList: () => void
  onClose: () => void
}

// Меню вкладки по долгому нажатию, порядок тот же, что на компьютере. Свою — изменить или удалить, готовую — спрятать.
// «Все» не прячется
export function TabMenu({ entry, layout, onEdit, onList, onClose }: Props) {
  const [removing, setRemoving] = useState(false)
  const { busy, error, run } = useAction()
  const { custom, id, label } = entry
  if (removing && custom !== null) return <RemoveTab tab={custom} onRemoved={onClose} onClose={onClose} />
  const go = (action: () => void) => () => {
    onClose()
    action()
  }
  return (
    <Sheet title={t('Вкладка «{name}»', { name: label })} onClose={onClose} testID="tab-menu">
      {custom !== null && <MenuRow icon="Pencil" label={t('Изменить вкладку…')} testID="tab-menu-edit" onPress={go(() => onEdit(id))} />}
      {custom === null && id !== TAB_ALL && (
        <MenuRow icon="Hide" label={t('Спрятать вкладку')} note={t('Вернуть — в «Настроить вкладки»')} disabled={busy} testID="tab-menu-hide" onPress={() => run(() => arrangeTabs(layout.order, [...layout.hidden, id]), onClose)} />
      )}
      <MenuRow icon="NewTab" label={t('Новая вкладка…')} disabled={layout.tabs.length >= MAX_TABS} testID="tab-menu-new" onPress={go(() => onEdit(null))} />
      <MenuRow icon="Tabs" label={t('Настроить вкладки…')} testID="tab-menu-list" onPress={go(onList)} />
      {custom !== null && <MenuRow icon="Trash" tone="danger" label={t('Удалить вкладку…')} testID="tab-menu-remove" onPress={() => setRemoving(true)} />}
      {error !== null && <ErrorText testID="tab-menu-error">{error}</ErrorText>}
    </Sheet>
  )
}
