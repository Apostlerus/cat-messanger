import { IconButton, PhoneIcon } from '@/shared/ui'

interface Props {
  disabled: boolean
  onClick: () => void
}

// Кнопка «Позвонить» в шапке чата
export function CallButton({ disabled, onClick }: Props) {
  return (
    <IconButton label="Позвонить" data-testid="call-button" disabled={disabled} onClick={onClick}>
      <PhoneIcon />
    </IconButton>
  )
}
