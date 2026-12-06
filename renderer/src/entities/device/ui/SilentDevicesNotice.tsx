import { Button, Notice, Text } from '@/shared/ui'
import { type DeviceInfo } from '../model/types'
import s from './SilentDevicesNotice.module.css'

interface Props {
  // Свои устройства, которые давно молчат
  silent: DeviceInfo[]
  // Открыть «Мои устройства»
  onOpen: () => void
}

// Напоминание о своих устройствах, которые давно не выходили на связь
export function SilentDevicesNotice({ silent, onOpen }: Props) {
  if (silent.length === 0) return null
  const names = silent.map((device) => '«' + device.name + '»').join(', ')
  return (
    <Notice as="section" tone="warning" className={s.root} data-testid="reminder" data-count={silent.length}>
      <Text tone="warning" size="s">
        {silent.length === 1 ? 'Ваше устройство ' + names + ' давно не выходило' : 'Ваши устройства ' + names + ' давно не выходили'}{' '}
        на связь. Если оно потеряно или заброшено, отзовите его, пока это ещё можно подтвердить.
      </Text>
      <Button size="s" data-testid="reminder-open" onClick={onOpen}>
        Мои устройства
      </Button>
    </Notice>
  )
}
