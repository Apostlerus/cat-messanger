import { editable, REACTIONS, type FeedEntry } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { ContextMenu, CopyIcon, MenuItem, MenuTiles, PencilIcon, ReplyIcon, TileButton, TrashIcon } from '@/shared/ui'
import s from './MessageMenu.module.css'

interface Props {
  entry: FeedEntry
  // Где открыть меню: точка в окне
  x: number
  y: number
  // В чат можно писать: без этого остаются только «Копировать» и «Удалить у себя»
  canWrite: boolean
  onReact: (cat: string, mine: boolean) => void
  onReply: () => void
  onEdit: () => void
  onRemove: () => void
  onClose: () => void
}

// Меню сообщения: реакции строкой котов, ниже — ответить, исправить, скопировать, удалить
export function MessageMenu({ entry, x, y, canWrite, onReact, onReply, onEdit, onRemove, onClose }: Props) {
  // Свои реакции: их может быть несколько, каждая отмечена
  const mine = entry.reactions.filter((one) => one.mine).map((one) => one.cat)
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }
  return (
    <ContextMenu x={x} y={y} onClose={onClose} data-testid="message-menu" data-pos={entry.pos}>
      {canWrite && (
        <MenuTiles>
          {REACTIONS.map((one) => (
            <TileButton
              key={one.cat}
              size="s"
              selected={mine.includes(one.cat)}
              title={one.title}
              aria-label={one.title}
              data-testid="menu-reaction"
              data-cat={one.cat}
              data-mine={mine.includes(one.cat) ? 'yes' : undefined}
              onClick={act(() => onReact(one.cat, mine.includes(one.cat)))}
            >
              <img className={s.cat} src={one.url} alt="" draggable={false} />
            </TileButton>
          ))}
        </MenuTiles>
      )}
      {canWrite && <MenuItem icon={<ReplyIcon />} label="Ответить" data-testid="menu-reply" onClick={act(onReply)} />}
      {canWrite && entry.mine && editable(entry.text, entry.image !== null) && (
        <MenuItem icon={<PencilIcon />} label="Изменить" data-testid="menu-edit" onClick={act(onEdit)} />
      )}
      {entry.text !== '' && editable(entry.text, entry.image !== null) && (
        <MenuItem icon={<CopyIcon />} label="Копировать текст" data-testid="menu-copy" onClick={act(() => void copyToClipboard(entry.text))} />
      )}
      <MenuItem icon={<TrashIcon />} label="Удалить" data-testid="menu-remove" onClick={act(onRemove)} />
    </ContextMenu>
  )
}
