import { t } from '@/shared/lang'
import { BrushIcon, IconButton } from '@/shared/ui'

interface Props {
  disabled: boolean
  onClick: () => void
}

// Кисточка рядом со скрепкой: открывает чистый лист
export function DrawButton({ disabled, onClick }: Props) {
  return (
    <IconButton label={t('Нарисовать')} data-testid="draw-button" disabled={disabled} onClick={onClick}>
      <BrushIcon />
    </IconButton>
  )
}
