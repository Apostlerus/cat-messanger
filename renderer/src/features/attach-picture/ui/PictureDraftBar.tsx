import { formatSize } from '@/shared/lib'
import { Bar, Button, Text, Thumbnail } from '@/shared/ui'
import { type PreparedPicture } from '../lib/prepare'
import s from './PictureDraftBar.module.css'

interface Props {
  draft: PreparedPicture
  onRemove: () => void
}

// Картинка, выбранная к отправке: полоска над полем ввода
export function PictureDraftBar({ draft, onRemove }: Props) {
  return (
    <Bar
      edge="top"
      className={s.root}
      data-testid="picture-draft"
      data-mime={draft.mime}
      data-width={draft.width}
      data-height={draft.height}
      data-size={draft.size}
      data-reduced={draft.reduced}
    >
      <Thumbnail src={draft.url} />
      <div className={s.text}>
        <div>
          Картинка {draft.width}×{draft.height}, {formatSize(draft.size)}
        </div>
        <Text as="div" tone="muted">
          {draft.reduced ? 'Уменьшена для отправки. ' : ''}Текст из поля ниже уйдёт подписью.
        </Text>
      </div>
      <Button variant="soft" size="s" data-testid="picture-remove" onClick={onRemove}>
        Убрать
      </Button>
    </Bar>
  )
}
