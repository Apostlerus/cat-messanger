import { arrangeTabs, MAX_TABS, moveTab, TAB_ALL, tabRow, type TabLayout } from '@/entities/chat'
import { useAction } from '@/shared/lib'
import { Button, ChevronDownIcon, ChevronUpIcon, DialogActions, ErrorText, IconButton, PencilIcon, Switch, Text } from '@/shared/ui'
import s from './TabsDialog.module.css'

interface Props {
  layout: TabLayout | null
  onEdit: (id: string | null) => void
}

// Все вкладки по порядку: «Все» всегда первая, готовые можно спрятать, свои — изменить, и все, кроме «Все», —
// переставить стрелками. Каждое изменение сразу уходит на все свои устройства
export function TabList({ layout, onEdit }: Props) {
  const { busy, error, run } = useAction()
  const row = tabRow(layout, true)
  const order = layout === null ? ['personal', 'groups'] : layout.order
  const hidden = layout === null ? [] : layout.hidden
  const own = layout === null ? 0 : layout.tabs.length
  const move = (id: string, by: -1 | 1) => {
    const at = order.indexOf(id)
    const next = order[at + by]
    if (next === undefined) return
    run(() => arrangeTabs(moveTab(order, id, next, by < 0), hidden))
  }
  const show = (id: string, on: boolean) => run(() => arrangeTabs(order, on ? hidden.filter((one) => one !== id) : [...hidden, id]))

  return (
    <div data-testid="tab-list-view">
      <ul className={s.list}>
        {row.map((entry) => {
          const at = order.indexOf(entry.id)
          const shown = !hidden.includes(entry.id)
          return (
            <li key={entry.id} className={s.item} data-testid="tab-list-item" data-tab={entry.id} data-shown={shown}>
              <span className={s.name}>
                <span className={s.label}>{entry.label}</span>
                <Text as="span" tone="muted" className={s.kind}>
                  {entry.id === TAB_ALL ? 'всегда первая' : entry.custom === null ? 'готовая' : 'своя'}
                </Text>
              </span>
              {entry.id !== TAB_ALL && (
                <>
                  {entry.custom === null ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shown}
                      aria-label={shown ? 'Спрятать вкладку' : 'Показывать вкладку'}
                      title={shown ? 'Показана' : 'Спрятана'}
                      className={s.toggle}
                      disabled={busy}
                      data-testid="tab-list-show"
                      onClick={() => show(entry.id, !shown)}
                    >
                      <Switch checked={shown} />
                    </button>
                  ) : (
                    <IconButton label="Изменить вкладку" size="s" data-testid="tab-list-edit" onClick={() => onEdit(entry.id)}>
                      <PencilIcon />
                    </IconButton>
                  )}
                  <IconButton label="Выше" size="s" disabled={busy || at <= 0} data-testid="tab-list-up" onClick={() => move(entry.id, -1)}>
                    <ChevronUpIcon />
                  </IconButton>
                  <IconButton label="Ниже" size="s" disabled={busy || at >= order.length - 1} data-testid="tab-list-down" onClick={() => move(entry.id, 1)}>
                    <ChevronDownIcon />
                  </IconButton>
                </>
              )}
            </li>
          )
        })}
      </ul>
      <Text tone="muted">Переставлять вкладки можно и мышью: перетащите вкладку в ряду над списком чатов.</Text>
      {error !== null && <ErrorText data-testid="dialog-error">{error}</ErrorText>}
      <DialogActions>
        <Button variant="soft" disabled={own >= MAX_TABS} data-testid="tab-list-new" onClick={() => onEdit(null)}>
          Новая вкладка
        </Button>
      </DialogActions>
    </div>
  )
}
