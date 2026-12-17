import { IconButton, MicIcon } from '@/shared/ui'

interface Props {
  disabled: boolean
  onClick: () => void
}

// Микрофон на месте «Отправить», пока поле пустое: записать голосовое
export function VoiceButton({ disabled, onClick }: Props) {
  return (
    <IconButton label="Записать голосовое" tone="accent" data-testid="voice-record" disabled={disabled} onClick={onClick}>
      <MicIcon />
    </IconButton>
  )
}
