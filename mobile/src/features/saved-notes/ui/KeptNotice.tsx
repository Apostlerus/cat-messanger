import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { t } from '@/shared/lang'
import { AttachmentAction, Text, useColors } from '~/shared/ui'

// Сообщение положено в «Сохранённые»: полоска поверх ленты, на несколько секунд. Лента под ней стоит на месте
const TIME = 6000

export function KeptNotice({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  const c = useColors()
  useEffect(() => {
    const timer = setTimeout(onClose, TIME)
    return () => clearTimeout(timer)
  }, [onClose])
  return (
    <View testID="kept-notice" accessibilityLiveRegion="polite" style={[s.root, { backgroundColor: c.bg }]}>
      <Text>{t('Сохранено')}</Text>
      <AttachmentAction testID="kept-open" onPress={onOpen}>
        {t('Открыть «Сохранённые»')}
      </AttachmentAction>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 16, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 12, elevation: 4 }
})
