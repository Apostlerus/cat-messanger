import { t } from '@/shared/lang'
import { SearchField } from '@/shared/ui'

interface Props {
  value: string
  onChange: (value: string) => void
}

// Поле поиска над списком чатов
export function ChatSearchField({ value, onChange }: Props) {
  return (
    <SearchField
      value={value}
      onChange={onChange}
      placeholder={t('Поиск')}
      inputProps={{ 'data-testid': 'chat-search' }}
      clearProps={{ 'data-testid': 'chat-search-clear' }}
    />
  )
}
