import { useState } from 'react'
import { type ChatInfo, type TabLayout } from '@/entities/chat'
import { t } from '@/shared/lang'
import { Dialog } from '@/shared/ui'
import { TabEditor } from './TabEditor'
import { TabList } from './TabList'

// С чего открыть окно: со списка всех вкладок или с правки одной (id: null — новая)
export type TabsStart = { view: 'list' } | { view: 'edit'; id: string | null }

interface Props {
  chats: ChatInfo[]
  layout: TabLayout | null
  start: TabsStart
  onClose: () => void
  // Создали новую вкладку: её можно открыть
  onCreated: (id: string) => void
}

// Свои вкладки: список всех и правка одной — в одном окне. Если окно открыли сразу на правке, после
// сохранения оно закрывается; если перешли к правке из списка — возвращается к списку
export function TabsDialog({ chats, layout, start, onClose, onCreated }: Props) {
  const [view, setView] = useState<TabsStart>(start)
  const [fromList, setFromList] = useState(start.view === 'list')
  const back = () => (fromList ? setView({ view: 'list' }) : onClose())

  if (view.view === 'list') {
    return (
      <Dialog title={t('Вкладки')} onClose={onClose}>
        <TabList
          layout={layout}
          onEdit={(id) => {
            setFromList(true)
            setView({ view: 'edit', id })
          }}
        />
      </Dialog>
    )
  }
  const tab = view.id === null || layout === null ? null : (layout.tabs.find((one) => one.id === view.id) ?? null)
  return (
    <Dialog title={tab === null ? t('Новая вкладка') : t('Вкладка «{name}»', { name: tab.name })} onClose={onClose} size="l">
      <TabEditor
        key={view.id ?? 'new'}
        chats={chats}
        tab={tab}
        onSaved={(id) => {
          if (tab === null) onCreated(id)
          back()
        }}
        onRemoved={back}
        onList={() => {
          setFromList(true)
          setView({ view: 'list' })
        }}
      />
    </Dialog>
  )
}
