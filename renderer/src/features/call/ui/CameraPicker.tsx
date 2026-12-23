import { t } from '@/shared/lang'
import { Select } from '@/shared/ui'
import { type CameraView } from '../lib/callCamera'

interface Props {
  camera: CameraView
  onChoose: (id: string) => void
  className?: string
}

// Какая камера включена и выбор другой. Видно ли её, человек смотрит по своей картинке
export function CameraPicker({ camera, onChoose, className }: Props) {
  const { devices, current } = camera
  return (
    <div className={className}>
      <Select
        block
        aria-label={t('Камера')}
        title={devices.find(({ id }) => id === current)?.name}
        data-testid="call-camera-choice"
        value={current}
        onChange={(evt) => onChoose(evt.target.value)}
      >
        {devices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </div>
  )
}
