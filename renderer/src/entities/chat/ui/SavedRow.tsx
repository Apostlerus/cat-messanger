import { Avatar, BookmarkIcon, ListItem } from '@/shared/ui'
import { SAVED_HINT, SAVED_TITLE } from '../lib/saved'

// Строка «Сохранённые», пока самого чата ещё нет: он заводится, когда его откроют впервые
export function SavedRow({ onOpen }: { onOpen: () => void }) {
  return (
    <ListItem
      data-testid="saved-row"
      leading={<Avatar seed={null} name={SAVED_TITLE} icon={<BookmarkIcon />} />}
      title={SAVED_TITLE}
      subtitle={SAVED_HINT}
      onClick={onOpen}
    />
  )
}
