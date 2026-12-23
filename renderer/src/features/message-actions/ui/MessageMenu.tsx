import { useState } from 'react'
import { type GroupPerson } from '@/entities/chat'
import { copyPicture, editable, REACTIONS, savePicture, type FeedEntry, type RemoveScope } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatMoment } from '@/shared/lib'
import { BookmarkIcon, BrushIcon, ContextMenu, CopyIcon, DoubleCheckIcon, DownloadIcon, GifIcon, MenuItem, MenuTiles, PencilIcon, ReplyIcon, Text, TileButton, TrashIcon } from '@/shared/ui'
import { ReadersList } from './ReadersList'
import s from './MessageMenu.module.css'

interface Props {
  chatId: string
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
  // Люди группы; null — это чат на двоих
  people: GroupPerson[] | null
  // Чат «Сохранённые»: там только сам человек, поэтому удаляют сразу у себя на всех устройствах
  saved?: boolean
  // Положить копию в «Сохранённые». Нет — пункта нет
  onKeep?: () => void
  // Положить гифку в свои (core/gifs.js); нет — пункта нет
  onKeepGif?: () => void
  // Дорисовать на картинке сообщения: рисунок встанет над полем ввода. Нет — пункта нет
  onDraw?: () => void
  // Картинку не получилось скопировать или сохранить
  onError: (text: string) => void
  onClose: () => void
}

// Меню сообщения: реакции строкой котов, ниже — ответить, исправить, скопировать, удалить.
// «Удалить» не закрывает меню, а показывает на его месте, у кого убрать. Так же и «Прочитали»: кто и когда
export function MessageMenu({ chatId, entry, x, y, canWrite, onReact, onReply, onEdit, onRemove, people, saved = false, onKeep, onKeepGif, onDraw, onError, onClose }: Props) {
  const [removing, setRemoving] = useState(false)
  const [reading, setReading] = useState(false)
  // Свои реакции: их может быть несколько, каждая отмечена
  const mine = entry.reactions.filter((one) => one.mine).map((one) => one.cat)
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }
  const shown = entry.image !== null && entry.image.state === 'ready'
  const withPicture = (fn: typeof copyPicture | typeof savePicture) => act(() => void fn(chatId, entry).catch((err: Error) => onError(err.message)))

  if (reading && people !== null) {
    return (
      <ContextMenu key="readers" x={x} y={y} onClose={onClose} data-testid="readers-menu" data-pos={entry.pos}>
        <Text as="div" tone="muted" size="s" className={s.title}>
          {t('Прочитали')}
        </Text>
        <ReadersList chatId={chatId} pos={entry.pos} people={people} />
      </ContextMenu>
    )
  }

  if (removing && saved) {
    return (
      <ContextMenu key="remove" x={x} y={y} onClose={onClose} data-testid="remove-menu" data-pos={entry.pos}>
        <Text as="div" tone="muted" size="s" className={s.title}>
          {t('Удалить безвозвратно?')}
        </Text>
        {canWrite && <MenuItem icon={<TrashIcon />} tone="danger" label={t('Удалить на всех моих устройствах')} data-testid="remove-all" onClick={act(() => onRemove('all'))} />}
        <MenuItem icon={<TrashIcon />} label={t('Только на этом устройстве')} data-testid="remove-me" onClick={act(() => onRemove('me'))} />
      </ContextMenu>
    )
  }

  if (removing) {
    // Своё — у всех, у остальных или у себя; чужое и своё в чате, куда писать нельзя, — только у себя
    const own = entry.mine && canWrite
    return (
      <ContextMenu key="remove" x={x} y={y} onClose={onClose} data-testid="remove-menu" data-pos={entry.pos}>
        <Text as="div" tone="muted" size="s" className={s.title}>
          {t('Удалить сообщение')}
        </Text>
        {own && <MenuItem icon={<TrashIcon />} tone="danger" label={t('Удалить у всех')} data-testid="remove-all" onClick={act(() => onRemove('all'))} />}
        {own && entry.removed === null && (
          <MenuItem
            icon={<TrashIcon />}
            label={people !== null ? t('Удалить у участников') : t('Удалить у собеседника')}
            title={t('У вас останется с пометкой')}
            data-testid="remove-others"
            onClick={act(() => onRemove('others'))}
          />
        )}
        <MenuItem icon={<TrashIcon />} label={t('Удалить у себя')} title={t('Только на этом устройстве')} data-testid="remove-me" onClick={act(() => onRemove('me'))} />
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
      {canWrite && <MenuItem icon={<ReplyIcon />} label={t('Ответить', { context: 'сообщение' })} data-testid="menu-reply" onClick={act(onReply)} />}
      {canWrite && entry.mine && (editable(entry) || entry.card !== null) && (
        <MenuItem icon={<PencilIcon />} label={t('Изменить')} data-testid="menu-edit" onClick={act(onEdit)} />
      )}
      {canWrite && onDraw !== undefined && shown && entry.image?.mime !== 'image/gif' && (
        <MenuItem icon={<BrushIcon />} label={t('Дорисовать')} data-testid="menu-draw" onClick={act(onDraw)} />
      )}
      {onKeep !== undefined && <MenuItem icon={<BookmarkIcon />} label={t('В сохранённые')} data-testid="menu-keep" onClick={act(onKeep)} />}
      {onKeepGif !== undefined && shown && entry.image?.mime === 'image/gif' && (
        <MenuItem icon={<GifIcon />} label={t('В гифки')} data-testid="menu-keep-gif" onClick={act(onKeepGif)} />
      )}
      {entry.text !== '' && (editable(entry) || (entry.card !== null && entry.card.kind !== 'secret')) && (
        <MenuItem icon={<CopyIcon />} label={t('Копировать текст')} data-testid="menu-copy" onClick={act(() => void copyToClipboard(entry.text))} />
      )}
      {shown && <MenuItem icon={<CopyIcon />} label={t('Копировать картинку')} data-testid="menu-copy-picture" onClick={withPicture(copyPicture)} />}
      {shown && <MenuItem icon={<DownloadIcon />} label={t('Сохранить картинку как…')} data-testid="menu-save-picture" onClick={withPicture(savePicture)} />}
      <MenuItem icon={<TrashIcon />} label={t('Удалить')} data-testid="menu-remove" onClick={() => setRemoving(true)} />
      {entry.read !== null && people !== null && (
        <MenuItem icon={<DoubleCheckIcon size={24} />} label={t('Прочитали: {count}', { count: entry.read.count })} data-testid="menu-readers" onClick={() => setReading(true)} />
      )}
      {entry.read !== null && people === null && (
        <Text as="div" tone="muted" size="s" className={s.title} data-testid="menu-read">
          {entry.read.at === null ? t('Прочитано') : t('Прочитано: {moment}', { moment: formatMoment(entry.read.at) })}
        </Text>
      )}
    </ContextMenu>
  )
}
