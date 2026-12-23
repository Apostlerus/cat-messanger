import { type PreviewDraft } from '@/entities/message'
import { t } from '@/shared/lang'
import { Bar, CloseIcon, IconButton, Text, Thumbnail } from '@/shared/ui'
import s from './LinkPreviewBar.module.css'

interface Props {
  preview: PreviewDraft
  onRefuse: () => void
}

// Полоска над полем ввода: какое превью ссылки уйдёт вместе с сообщением
export function LinkPreviewBar({ preview, onRefuse }: Props) {
  return (
    <Bar edge="top" className={s.root} data-testid="link-preview" data-url={preview.url} data-picture={preview.image !== null}>
      {preview.image !== null && <Thumbnail src={'data:image/jpeg;base64,' + preview.image.data} size={44} />}
      <div className={s.words}>
        <Text as="div" size="s" weight="medium" truncate>
          {preview.title === '' ? t('Картинка') : preview.title}
        </Text>
        <Text as="div" tone="muted" size="s" truncate>
          {preview.text === '' ? preview.url : preview.text}
        </Text>
      </div>
      <IconButton label={t('Отправить без превью')} data-testid="link-preview-refuse" onClick={onRefuse}>
        <CloseIcon />
      </IconButton>
    </Bar>
  )
}
