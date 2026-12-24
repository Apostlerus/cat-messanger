import { type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@/shared/lang'
import { Text } from './Text'
import { useColors } from './theme/theme'
import { radius } from './theme/tokens'

interface Props {
  // Заголовок над пунктами
  title?: string
  onClose: () => void
  children: ReactNode
  // Кнопка под пунктами: стоит на месте, даже когда их много
  footer?: ReactNode
  // Внутри список, который прокручивается сам
  scrolls?: boolean
  testID?: string
}

// Панель снизу: меню сообщения, чата, вопрос перед удалением. Закрывается нажатием мимо и кнопкой «Назад»
export function Sheet({ title, onClose, children, footer, scrolls = false, testID }: Props) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const heading = title !== undefined && (
    <Text size="s" tone="muted" style={s.title}>
      {title}
    </Text>
  )
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('Закрыть')} testID="sheet-close" style={[s.back, { backgroundColor: c.overlayDialog }]} onPress={onClose} />
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, s.place, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View testID={testID} style={[s.sheet, { backgroundColor: c.bg, paddingBottom: insets.bottom + 8 }]}>
          {scrolls ? (
            <>
              {heading}
              {children}
            </>
          ) : (
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
              {heading}
              {children}
            </ScrollView>
          )}
          {footer !== undefined && <View style={s.footer}>{footer}</View>}
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  back: { flex: 1 },
  // На боку панель уже экрана: стоит посередине между кнопками Android и вырезом под камеру
  place: { justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { maxHeight: '85%', width: '100%', maxWidth: 560, borderTopLeftRadius: radius.xl + 4, borderTopRightRadius: radius.xl + 4, paddingTop: 12, paddingHorizontal: 16 },
  title: { paddingVertical: 6 },
  footer: { paddingTop: 10, paddingBottom: 4, gap: 6 }
})
