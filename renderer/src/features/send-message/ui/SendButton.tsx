import { t } from '@/shared/lang'
import { IconButton, SendIcon } from '@/shared/ui'

interface Props {
  disabled: boolean
  onClick: () => void
}

// Кнопка «Отправить» справа от поля
export function SendButton({ disabled, onClick }: Props) {
  return (
    <IconButton label={t('Отправить')} tone="accent" data-testid="composer-send" disabled={disabled} onClick={onClick}>
      <SendIcon />
    </IconButton>
  )
}
