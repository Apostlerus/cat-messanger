import { arrangeTabs, MAX_TABS, TAB_ALL, type TabEntry, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ContextMenu, ErrorText, HideIcon, MenuItem, PencilIcon, PlusIcon, TabsIcon, TrashIcon } from '@/shared/ui'
import s from './TabMenu.module.css'

interface Props {
  entry: TabEntry
  layout: TabLayout | null
  x: number
  y: number
  // Открыть окно вкладок: на правке этой (или новой — null) или на списке всех
  onEdit: (id: string | null) => void
  onList: () => void
  // Спросить «Удалить вкладку?»
  onRemove: () => void
  onClose: () => void
}

// Меню вкладки по правой кнопке мыши. Свою — изменить или удалить, готовую — спрятать. «Все» не прячется
export function TabMenu({ entry, layout, x, y, onEdit, onList, onRemove, onClose }: Props) {
  const { busy, error, run } = useAction()
  const own = layout === null ? 0 : layout.tabs.length
  const order = layout === null ? ['personal', 'groups'] : layout.order
  const hidden = layout === null ? [] : layout.hidden
  const open = (action: () => void) => () => {
    onClose()
    action()
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose} data-testid="tab-menu" data-tab={entry.id}>
      {entry.custom !== null && <MenuItem icon={<PencilIcon />} label={t('Изменить вкладку…')} data-testid="tab-menu-edit" onClick={open(() => onEdit(entry.id))} />}
      {entry.custom === null && entry.id !== TAB_ALL && (
        <MenuItem
          icon={<HideIcon />}
          label={t('Спрятать вкладку')}
          title={t('Вернуть — в «Настроить вкладки»')}
          disabled={busy}
          data-testid="tab-menu-hide"
          onClick={() => run(() => arrangeTabs(order, [...hidden, entry.id]), onClose)}
        />
      )}
      {entry.custom !== null && (
        <MenuItem icon={<TrashIcon />} tone="danger" label={t('Удалить вкладку…')} data-testid="tab-menu-remove" onClick={open(onRemove)} />
      )}
      <MenuItem icon={<PlusIcon />} label={t('Новая вкладка…')} disabled={own >= MAX_TABS} data-testid="tab-menu-new" onClick={open(() => onEdit(null))} />
      <MenuItem icon={<TabsIcon />} label={t('Настроить вкладки…')} data-testid="tab-menu-list" onClick={open(onList)} />
      {error !== null && (
        <ErrorText className={s.error} data-testid="tab-menu-error">
          {error}
        </ErrorText>
      )}
    </ContextMenu>
  )
}
