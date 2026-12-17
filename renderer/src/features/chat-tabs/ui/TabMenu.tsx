import { useState } from 'react'
import { arrangeTabs, MAX_TABS, removeTab, TAB_ALL, type TabEntry, type TabLayout } from '@/entities/chat'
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
  onClose: () => void
}

// Меню вкладки по правой кнопке мыши. Свою — изменить или удалить, готовую — спрятать. «Все» не прячется
export function TabMenu({ entry, layout, x, y, onEdit, onList, onClose }: Props) {
  const { busy, error, run } = useAction()
  const [sure, setSure] = useState(false) // «Удалить вкладку» нажали один раз: спросили, точно ли
  const own = layout === null ? 0 : layout.tabs.length
  const order = layout === null ? ['personal', 'groups'] : layout.order
  const hidden = layout === null ? [] : layout.hidden
  const open = (action: () => void) => () => {
    onClose()
    action()
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose} data-testid="tab-menu" data-tab={entry.id}>
      {entry.custom !== null && <MenuItem icon={<PencilIcon />} label="Изменить вкладку…" data-testid="tab-menu-edit" onClick={open(() => onEdit(entry.id))} />}
      {entry.custom === null && entry.id !== TAB_ALL && (
        <MenuItem
          icon={<HideIcon />}
          label="Спрятать вкладку"
          title="Вернуть — в «Настроить вкладки»"
          disabled={busy}
          data-testid="tab-menu-hide"
          onClick={() => run(() => arrangeTabs(order, [...hidden, entry.id]), onClose)}
        />
      )}
      {entry.custom !== null && (
        <MenuItem
          icon={<TrashIcon />}
          tone="danger"
          label={sure ? 'Точно удалить? Чаты останутся' : 'Удалить вкладку'}
          disabled={busy}
          data-testid="tab-menu-remove"
          onClick={() => (sure ? run(() => removeTab(entry.id), onClose) : setSure(true))}
        />
      )}
      <MenuItem icon={<PlusIcon />} label="Новая вкладка…" disabled={own >= MAX_TABS} data-testid="tab-menu-new" onClick={open(() => onEdit(null))} />
      <MenuItem icon={<TabsIcon />} label="Настроить вкладки…" data-testid="tab-menu-list" onClick={open(onList)} />
      {error !== null && (
        <ErrorText className={s.error} data-testid="tab-menu-error">
          {error}
        </ErrorText>
      )}
    </ContextMenu>
  )
}
