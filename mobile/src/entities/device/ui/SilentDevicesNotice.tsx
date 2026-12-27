import { StyleSheet, View } from 'react-native'
import { silentDevices, silentReminder, type DeviceList } from '@/entities/device'
import { t } from '@/shared/lang'
import { Button, Notice, Text } from '~/shared/ui'

// Напоминание о своих устройствах, которые давно не выходили на связь: строка над списком чатов. Что с ними делать,
// написано в «Мои устройства», у самого устройства
export function SilentDevicesNotice({ devices, onOpen }: { devices: DeviceList | null; onOpen: () => void }) {
  const reminder = silentReminder(silentDevices(devices))
  if (reminder === null) return null
  return (
    <Notice testID="reminder">
      <View style={s.line}>
        <Text tone="warning" size="s" accessibilityLabel={reminder.why} style={s.words}>
          {reminder.line}
        </Text>
        <Button variant="soft" testID="reminder-open" onPress={onOpen}>
          {t('Проверить')}
        </Button>
      </View>
    </Notice>
  )
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1 }
})
