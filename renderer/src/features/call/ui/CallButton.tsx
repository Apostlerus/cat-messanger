import { t } from '@/shared/lang'
import { CameraIcon, IconButton, PhoneIcon } from '@/shared/ui'

interface Props {
  // Позвонить с видео: своя камера включится сразу
  video?: boolean
  disabled: boolean
  onClick: () => void
}

// Кнопка звонка в шапке чата: голосом или с видео
export function CallButton({ video = false, disabled, onClick }: Props) {
  return (
    <IconButton
      label={video ? t('Позвонить с видео') : t('Позвонить')}
      data-testid={video ? 'video-call-button' : 'call-button'}
      disabled={disabled}
      onClick={onClick}
    >
      {video ? <CameraIcon /> : <PhoneIcon />}
    </IconButton>
  )
}
