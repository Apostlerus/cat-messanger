import { type MouseEvent } from 'react'
import { plural, t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { Bar, BrushIcon, Button, Clickable, CloseIcon, cx, FileIcon, IconButton, Text, Thumbnail } from '@/shared/ui'
import { type AttachDraft } from '../model/useAttachDraft'
import s from './AttachDraftBar.module.css'

interface Props {
  drafts: AttachDraft[]
  // Сколько ещё готовится
  waiting: number
  onRemove: (draft: AttachDraft) => void
  onClear: () => void
  // Дорисовать на картинке перед отправкой; у файла не бывает
  onDraw: (draft: AttachDraft, url: string) => void
}

const nameOf = (draft: AttachDraft) => (draft.kind === 'picture' ? t('Картинка {width}×{height}', { width: draft.picture.width, height: draft.picture.height }) : draft.file.name)
const sizeOf = (draft: AttachDraft) => formatSize(draft.kind === 'picture' ? draft.picture.size : draft.file.size)
// GIF после рисунка остался бы одним кадром: его не дорисовывают
const drawable = (draft: AttachDraft) => draft.kind === 'picture' && draft.picture.mime !== 'image/gif'

// Нажатие мышью не забирает фокус у поля ввода
const keepFocus = (evt: MouseEvent) => evt.preventDefault()

// Картинки и файлы, выбранные к отправке: полоска над полем ввода. Одно вложение названо, несколько стоят рядом
export function AttachDraftBar(props: Props) {
  if (props.drafts.length + props.waiting > 1) return <Several {...props} />
  return props.drafts.length === 0 ? null : <Single {...props} draft={props.drafts[0]} />
}

function Single({ draft, onRemove, onDraw }: Props & { draft: AttachDraft }) {
  const remove = (
    <Button variant="soft" size="s" data-testid="picture-remove" onMouseDown={keepFocus} onClick={() => onRemove(draft)}>
      {t('Убрать')}
    </Button>
  )
  if (draft.kind === 'picture') {
    const { picture } = draft
    return (
      <Bar
        edge="top"
        className={s.root}
        data-testid="picture-draft"
        data-mime={picture.mime}
        data-width={picture.width}
        data-height={picture.height}
        data-size={picture.size}
        data-reduced={picture.reduced}
      >
        <Thumbnail src={picture.url} />
        <div className={s.text}>
          <div>
            {t('Картинка {width}×{height}, {size}', { width: picture.width, height: picture.height, size: sizeOf(draft) })}
          </div>
          <Text as="div" tone="muted">
            {t('{reduced}Текст из поля ниже уйдёт подписью.', { reduced: picture.reduced ? t('Уменьшена для отправки. ') : '' })}
          </Text>
        </div>
        {drawable(draft) && (
          <Button variant="soft" size="s" data-testid="picture-draw" onClick={() => onDraw(draft, picture.url)}>
            {t('Дорисовать')}
          </Button>
        )}
        {remove}
      </Bar>
    )
  }
  const { file } = draft
  return (
    <Bar edge="top" className={s.root} data-testid="file-draft" data-name={file.name} data-size={file.size} data-pasted={file.ticket === null}>
      <span className={s.icon}>
        <FileIcon />
      </span>
      <div className={s.text}>
        <div className={s.name} title={file.name}>
          {file.name}
        </div>
        <Text as="div" tone="muted">
          {t('{size}. Текст из поля ниже уйдёт подписью.', { size: sizeOf(draft) })}
        </Text>
      </div>
      {remove}
    </Bar>
  )
}

// Стоят в том порядке, в каком уйдут. Что ещё готовится — пустыми местами в конце
function Several({ drafts, waiting, onRemove, onClear, onDraw }: Props) {
  const count = drafts.length + waiting
  return (
    <Bar edge="top" className={s.several} data-testid="attach-drafts" data-waiting={waiting} onMouseDown={keepFocus}>
      <ul className={s.tiles}>
        {drafts.map((draft) => (
          <Tile key={draft.id} draft={draft} onRemove={onRemove} onDraw={onDraw} />
        ))}
        {Array.from({ length: waiting }, (_, place) => (
          <li key={'waiting-' + place} className={cx(s.tile, s.blank)} />
        ))}
      </ul>
      <Text as="span" tone="muted" size="s" className={s.text} data-testid="attach-words">
        {waiting > 0
          ? t('Готовим к отправке: {ready} из {count}…', { ready: drafts.length, count })
          : t('{count}: каждое уйдёт своим сообщением, текст — подписью к первому', { count: plural(count, '{n} вложение|{n} вложения|{n} вложений') })}
      </Text>
      <Button variant="soft" size="s" data-testid="attach-clear" onClick={onClear}>
        {t('Убрать все')}
      </Button>
    </Bar>
  )
}

function Tile({ draft, onRemove, onDraw }: Pick<Props, 'onRemove' | 'onDraw'> & { draft: AttachDraft }) {
  const name = nameOf(draft)
  const about = name + ', ' + sizeOf(draft)
  return (
    <li className={s.tile} title={about} data-testid="attach-tile" data-kind={draft.kind} data-name={name}>
      {draft.kind === 'file' ? (
        <div className={s.file}>
          <FileIcon />
          <Text as="span" size="xs" truncate className={s.fileName}>
            {name}
          </Text>
        </div>
      ) : drawable(draft) ? (
        <Clickable className={s.draw} title={t('{about}. Нажмите, чтобы дорисовать', { about })} aria-label={t('Дорисовать: {name}', { name })} data-testid="attach-draw" onClick={() => onDraw(draft, draft.picture.url)}>
          <img src={draft.picture.thumb} alt="" draggable={false} />
          <span className={s.brush}>
            <BrushIcon size={20} />
          </span>
        </Clickable>
      ) : (
        <img src={draft.picture.thumb} alt={name} draggable={false} />
      )}
      <IconButton label={t('Убрать вложение: {nameOf}', { nameOf: name })} size="s" tone="scrim" className={s.remove} data-testid="attach-remove" onClick={() => onRemove(draft)}>
        <CloseIcon size={14} />
      </IconButton>
    </li>
  )
}
