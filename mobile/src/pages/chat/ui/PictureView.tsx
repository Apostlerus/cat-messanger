import { Image, Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { IconButton, useColors } from '~/shared/ui'

// Картинка во весь экран. Закрывается нажатием и кнопкой «Назад»
export function PictureView({ url, onClose }: { url: string; onClose: () => void }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View testID="picture-view" style={[s.fill, { backgroundColor: c.overlayLightbox }]}>
        <Pressable accessibilityLabel="Закрыть" style={s.fill} onPress={onClose}>
          <Image source={{ uri: url }} resizeMode="contain" style={s.fill} />
        </Pressable>
        <View style={[s.close, { top: insets.top + 6 }]}>
          <IconButton name="Close" label="Закрыть" color={c.onDark} onPress={onClose} />
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  close: { position: 'absolute', right: 8 }
})
