import { useState } from 'react'
import { type GroupPerson } from '@/entities/chat'
import { copyPicture, editable, isOwnSticker, REACTIONS, savePicture, type CollectionKind, type FeedEntry } from '@/entities/message'
import { copyToClipboard } from '@/shared/api'
import { t } from '@/shared/lang'
import { formatMoment } from '@/shared/lib'
import { BookmarkIcon, BrushIcon, ContextMenu, CopyIcon, DoubleCheckIcon, DownloadIcon, GifIcon, MenuItem, MenuTiles, PencilIcon, ReplyIcon, StickerIcon, Text, TileButton, TrashIcon } from '@/shared/ui'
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
  // Спросить, у кого удалить (RemoveDialog)
  onRemove: () => void
  // Люди группы; null — это чат на двоих
  people: GroupPerson[] | null
  // Положить копию в «Сохранённые». Нет — пункта нет
  onKeep?: () => void
  // Взять гифку или стикер в свои (core/collection.js); нет — пункта нет
  onKeepOwn?: (kind: CollectionKind) => void
  // Дорисовать на картинке сообщения: рисунок встанет над полем ввода. Нет — пункта нет
  onDraw?: () => void
  // Картинку не получилось скопировать или сохранить
  onError: (text: string) => void
  onClose: () => void
}

// Меню сообщения: реакции строкой котов, ниже по порядку — ответить, скопировать, исправить, отложить в «Сохранённые»,
// что можно сделать с картинкой, кто прочитал и последним удалить (у кого — спросит окно).
// «Прочитали» не закрывает меню, а показывает на его месте, кто и когда
export function MessageMenu({ chatId, entry, x, y, canWrite, onReact, onReply, onEdit, onRemove, people, onKeep, onKeepOwn, onDraw, onError, onClose }: Props) {
  const [reading, setReading] = useState(false)
  // Свои реакции: их может быть несколько, каждая отмечена
  const mine = entry.reactions.filter((one) => one.mine).map((one) => one.cat)
  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }
  const shown = entry.image !== null && entry.image.state === 'ready'
  const sticker = isOwnSticker(entry.text, entry.image !== null)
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
      {entry.text !== '' && (editable(entry) || (entry.card !== null && entry.card.kind !== 'secret')) && (
        <MenuItem icon={<CopyIcon />} label={t('Копировать текст')} data-testid="menu-copy" onClick={act(() => void copyToClipboard(entry.text))} />
      )}
      {shown && <MenuItem icon={<CopyIcon />} label={t('Копировать картинку')} data-testid="menu-copy-picture" onClick={withPicture(copyPicture)} />}
      {canWrite && entry.mine && (editable(entry) || entry.card !== null) && (
        <MenuItem icon={<PencilIcon />} label={t('Изменить')} data-testid="menu-edit" onClick={act(onEdit)} />
      )}
      {onKeep !== undefined && <MenuItem icon={<BookmarkIcon />} label={t('В сохранённые')} data-testid="menu-keep" onClick={act(onKeep)} />}
      {canWrite && onDraw !== undefined && shown && !sticker && entry.image?.mime !== 'image/gif' && (
        <MenuItem icon={<BrushIcon />} label={t('Дорисовать')} data-testid="menu-draw" onClick={act(onDraw)} />
      )}
      {onKeepOwn !== undefined && shown && sticker && (
        <MenuItem icon={<StickerIcon />} label={t('В мои стикеры')} data-testid="menu-keep-sticker" onClick={act(() => onKeepOwn('stickers'))} />
      )}
      {onKeepOwn !== undefined && shown && !sticker && entry.image?.mime === 'image/gif' && (
        <MenuItem icon={<GifIcon />} label={t('В гифки')} data-testid="menu-keep-gif" onClick={act(() => onKeepOwn('gifs'))} />
      )}
      {shown && <MenuItem icon={<DownloadIcon />} label={t('Сохранить картинку как…')} data-testid="menu-save-picture" onClick={withPicture(savePicture)} />}
      {entry.read !== null && people !== null && (
        <MenuItem icon={<DoubleCheckIcon size={24} />} label={t('Прочитали: {count}', { count: entry.read.count })} data-testid="menu-readers" onClick={() => setReading(true)} />
      )}
      {entry.read !== null && people === null && (
        <Text as="div" tone="muted" size="s" className={s.title} data-testid="menu-read">
          {entry.read.at === null ? t('Прочитано') : t('Прочитано: {moment}', { moment: formatMoment(entry.read.at) })}
        </Text>
      )}
      <MenuItem icon={<TrashIcon />} label={t('Удалить…')} data-testid="menu-remove" onClick={act(onRemove)} />
    </ContextMenu>
  )
}
