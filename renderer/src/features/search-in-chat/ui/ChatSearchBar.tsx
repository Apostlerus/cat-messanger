import { useEffect, useRef, type KeyboardEvent } from 'react'
import { t } from '@/shared/lang'
import { Bar, ChevronDownIcon, ChevronUpIcon, CloseIcon, IconButton, SearchField, Text } from '@/shared/ui'
import s from './ChatSearchBar.module.css'

interface Props {
  query: string
  onQuery: (query: string) => void
  // «3 из 12», «Ничего не нашлось», «…» пока ищем; пусто — искать пока нечего
  count: string
  canOlder: boolean
  canNewer: boolean
  onOlder: () => void
  onNewer: () => void
  onClose: () => void
  // Растёт с каждым Ctrl+F: курсор встаёт в поле, набранное выделяется
  focus: number
}

// Строка поиска по открытому чату над лентой. Enter и ↑ — к более раннему найденному, Shift+Enter и ↓ — к более
// позднему, Esc закрывает
export function ChatSearchBar({ query, onQuery, count, canOlder, canNewer, onOlder, onNewer, onClose, focus }: Props) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const input = root.current?.querySelector('input')
    input?.focus()
    input?.select()
  }, [focus])

  const onKeyDown = (evt: KeyboardEvent<HTMLInputElement>) => {
    if (evt.key === 'Escape') onClose()
    else if (evt.key === 'Enter') (evt.shiftKey ? onNewer : onOlder)()
    else if (evt.key === 'ArrowUp') onOlder()
    else if (evt.key === 'ArrowDown') onNewer()
    else return
    evt.preventDefault()
  }

  return (
    <Bar edge="bottom" className={s.root} data-testid="chat-find">
      <div ref={root} className={s.field}>
        <SearchField
          value={query}
          onChange={onQuery}
          placeholder={t('Поиск в этом чате')}
          inputProps={{ 'data-testid': 'chat-find-input', onKeyDown }}
          clearProps={{ 'data-testid': 'chat-find-clear' }}
        />
      </div>
      <Text as="span" size="s" tone="muted" className={s.count} data-testid="chat-find-count" aria-live="polite">
        {count}
      </Text>
      <IconButton label={t('Раньше (Enter)')} data-testid="chat-find-older" disabled={!canOlder} onClick={onOlder}>
        <ChevronUpIcon />
      </IconButton>
      <IconButton label={t('Позже (Shift+Enter)')} data-testid="chat-find-newer" disabled={!canNewer} onClick={onNewer}>
        <ChevronDownIcon />
      </IconButton>
      <IconButton label={t('Закрыть поиск (Esc)')} data-testid="chat-find-close" onClick={onClose}>
        <CloseIcon />
      </IconButton>
    </Bar>
  )
}
