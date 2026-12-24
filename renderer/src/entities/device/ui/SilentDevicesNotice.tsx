import { t } from '@/shared/lang'
import { Button, Notice, Text } from '@/shared/ui'
import { type DeviceInfo } from '../model/types'
import s from './SilentDevicesNotice.module.css'

interface Props {
  // Свои устройства, которые давно молчат
  silent: DeviceInfo[]
  // Открыть «Мои устройства»
  onOpen: () => void
}

// Напоминание о своих устройствах, которые давно не выходили на связь. Одна строка над списком чатов: что с ними делать,
// написано в «Мои устройства», у самого устройства. Полностью — в подсказке
export function SilentDevicesNotice({ silent, onOpen }: Props) {
  if (silent.length === 0) return null
  const names = silent.map((device) => t('«{title}»', { title: device.name })).join(', ')
  const why =
    silent.length === 1
      ? t('Ваше устройство {names} давно не выходило на связь. Если оно потеряно или заброшено, отзовите его, пока это ещё можно подтвердить.', { names })
      : t('Ваши устройства {names} давно не выходили на связь. Если оно потеряно или заброшено, отзовите его, пока это ещё можно подтвердить.', { names })
  return (
    <Notice as="section" tone="warning" className={s.root} title={why} data-testid="reminder" data-count={silent.length}>
      <Text as="span" tone="warning" size="s" className={s.text}>
        {t('Давно не в сети: {names}', { names })}
      </Text>
      <Button size="s" variant="soft" data-testid="reminder-open" onClick={onOpen}>
        {t('Проверить')}
      </Button>
    </Notice>
  )
}
