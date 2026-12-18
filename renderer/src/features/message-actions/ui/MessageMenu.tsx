import { useState } from 'react'
import { editable, REACTIONS, type FeedEntry, type RemoveScope } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { BookmarkIcon, BrushIcon, ContextMenu, CopyIcon, MenuItem, MenuTiles, PencilIcon, ReplyIcon, Text, TileButton, TrashIcon } from '@/shared/ui'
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
  // Убрать сообщение: у себя, у остальных или у всех
  onRemove: (scope: RemoveScope) => void
  // Группа: «у участников», а не «у собеседника»
  group: boolean
  // Чат «Сохранённые»: там только сам человек, поэтому удаляют сразу у себя на всех устройствах
  saved?: boolean
  // Положить копию в «Сохранённые». Нет — пункта нет
  onKeep?: () => void
  // Дорисовать на картинке сообщения: рисунок встанет над полем ввода. Нет — пункта нет
  onDraw?: () => void
  onClose: () => void
}

// Меню сообщения: реакции строкой котов, ниже — ответить, исправить, скопировать, удалить.
// «Удалить» не закрывает меню, а показывает на его месте, у кого убрать
export function MessageMenu({ entry, x, y, canWrite, onReact, onReply, onEdit, onRemove, group, saved = false, onKeep, onDraw, onClose }: Props) {
  const [removing, setRemoving] = useState(false)
  // Свои реакции: их может быть несколько, каждая отмечена
  const mine = entry.reactions.filter((one) => one.mine).map((one) => one.cat)
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }

  if (removing && saved) {
    return (
      <ContextMenu key="remove" x={x} y={y} onClose={onClose} data-testid="remove-menu" data-pos={entry.pos}>
        <Text as="div" tone="muted" size="s" className={s.title}>
          Удалить безвозвратно?
        </Text>
        {canWrite && <MenuItem icon={<TrashIcon />} tone="danger" label="Удалить на всех моих устройствах" data-testid="remove-all" onClick={act(() => onRemove('all'))} />}
        <MenuItem icon={<TrashIcon />} label="Только на этом устройстве" data-testid="remove-me" onClick={act(() => onRemove('me'))} />
      </ContextMenu>
    )
  }

  if (removing) {
    // Своё — у всех, у остальных или у себя; чужое и своё в чате, куда писать нельзя, — только у себя
    const own = entry.mine && canWrite
    return (
      <ContextMenu key="remove" x={x} y={y} onClose={onClose} data-testid="remove-menu" data-pos={entry.pos}>
        <Text as="div" tone="muted" size="s" className={s.title}>
          Удалить сообщение
        </Text>
        {own && <MenuItem icon={<TrashIcon />} tone="danger" label="Удалить у всех" data-testid="remove-all" onClick={act(() => onRemove('all'))} />}
        {own && entry.removed === null && (
          <MenuItem
            icon={<TrashIcon />}
            label={group ? 'Удалить у участников' : 'Удалить у собеседника'}
            title="У вас останется с пометкой"
            data-testid="remove-others"
            onClick={act(() => onRemove('others'))}
          />
        )}
        <MenuItem icon={<TrashIcon />} label="Удалить у себя" title="Только на этом устройстве" data-testid="remove-me" onClick={act(() => onRemove('me'))} />
      </ContextMenu>
    )
  }

  return (
    <ContextMenu key="main" x={x} y={y} onClose={onClose} data-testid="message-menu" data-pos={entry.pos}>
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
      {canWrite && entry.mine && (editable(entry) || entry.card !== null) && (
        <MenuItem icon={<PencilIcon />} label="Изменить" data-testid="menu-edit" onClick={act(onEdit)} />
      )}
      {canWrite && onDraw !== undefined && entry.image !== null && entry.image.state === 'ready' && entry.image.mime !== 'image/gif' && (
        <MenuItem icon={<BrushIcon />} label="Дорисовать" data-testid="menu-draw" onClick={act(onDraw)} />
      )}
      {onKeep !== undefined && <MenuItem icon={<BookmarkIcon />} label="В сохранённые" data-testid="menu-keep" onClick={act(onKeep)} />}
      {entry.text !== '' && (editable(entry) || (entry.card !== null && entry.card.kind !== 'secret')) && (
        <MenuItem icon={<CopyIcon />} label="Копировать текст" data-testid="menu-copy" onClick={act(() => void copyToClipboard(entry.text))} />
      )}
      <MenuItem icon={<TrashIcon />} label="Удалить" data-testid="menu-remove" onClick={() => setRemoving(true)} />
    </ContextMenu>
  )
}
