import { formatSize } from '@/shared/lib'
import { Bar, Button, FileIcon, Text, Thumbnail } from '@/shared/ui'
import { type AttachDraft } from '../model/useAttachDraft'
import s from './AttachDraftBar.module.css'

interface Props {
  draft: AttachDraft
  onRemove: () => void
  // Дорисовать на картинке перед отправкой; у файла не бывает
  onDraw?: (url: string) => void
}

// Картинка или файл, выбранные к отправке: полоска над полем ввода
export function AttachDraftBar({ draft, onRemove, onDraw }: Props) {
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
            Картинка {picture.width}×{picture.height}, {formatSize(picture.size)}
          </div>
          <Text as="div" tone="muted">
            {picture.reduced ? 'Уменьшена для отправки. ' : ''}Текст из поля ниже уйдёт подписью.
          </Text>
        </div>
        {/* GIF после рисунка остался бы одним кадром: его не дорисовывают */}
        {onDraw !== undefined && picture.mime !== 'image/gif' && (
          <Button variant="soft" size="s" data-testid="picture-draw" onClick={() => onDraw(picture.url)}>
            Дорисовать
          </Button>
        )}
        <Button variant="soft" size="s" data-testid="picture-remove" onClick={onRemove}>
          Убрать
        </Button>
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
          {formatSize(file.size)}. Текст из поля ниже уйдёт подписью.
        </Text>
      </div>
      <Button variant="soft" size="s" data-testid="picture-remove" onClick={onRemove}>
        Убрать
      </Button>
    </Bar>
  )
}
