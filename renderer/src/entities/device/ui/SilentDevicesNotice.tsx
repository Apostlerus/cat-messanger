import { t } from '@/shared/lang'
import { Button, Notice, Text } from '@/shared/ui'
import { silentReminder } from '../lib/notes'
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
  const reminder = silentReminder(silent)
  if (reminder === null) return null
  return (
    <Notice as="section" tone="warning" className={s.root} title={reminder.why} data-testid="reminder" data-count={silent.length}>
      <Text as="span" tone="warning" size="s" className={s.text}>
        {reminder.line}
      </Text>
      <Button size="s" variant="soft" data-testid="reminder-open" onClick={onOpen}>
        {t('Проверить')}
      </Button>
    </Notice>
  )
}
