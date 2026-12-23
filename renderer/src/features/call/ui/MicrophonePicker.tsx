import { useEffect, useState } from 'react'
import { t } from '@/shared/lang'
import { cx, Meter, Select, Text } from '@/shared/ui'
import { type MicrophoneView } from '../lib/callMicrophone'
import s from './MicrophonePicker.module.css'

interface Props {
  mic: MicrophoneView
  // Громкость сейчас, от 0 до 1
  level: () => number
  onChoose: (id: string) => void
  className?: string
}

// Какой микрофон включён, слышно ли его, и выбор другого
export function MicrophonePicker({ mic, level, onChoose, className }: Props) {
  const { devices, current, on, silent } = mic
  return (
    <div className={cx(s.root, className)}>
      <Select
        block
        aria-label={t('Микрофон')}
        title={devices.find(({ id }) => id === current)?.name}
        data-testid="call-mic"
        value={current}
        onChange={(evt) => onChoose(evt.target.value)}
      >
        {devices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
      {on && <Loudness level={level} />}
      {on && silent && (
        <Text as="div" tone="warning" size="s" data-testid="call-mic-silent">
          {t('Микрофон молчит: вас не слышно. Выберите другой или проверьте кнопку на самом микрофоне')}
        </Text>
      )}
    </div>
  )
}

// Полоска громкости. Меняется десять раз в секунду, поэтому следит за звуком сама, а не через состояние звонка
function Loudness({ level }: { level: () => number }) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setValue(level()), 100)
    return () => clearInterval(timer)
  }, [level])
  return <Meter label={t('Громкость микрофона')} value={value} data-testid="call-mic-level" />
}
