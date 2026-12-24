import { Image, Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { saveAttachment, shareAttachment } from '~/entities/message'
import { toast } from '~/shared/native'
import { IconButton, useColors } from '~/shared/ui'

interface Props {
  chatId: string
  entry: FeedEntry
  url: string
  onClose: () => void
}

// Картинка во весь экран. Закрывается нажатием и кнопкой «Назад»; вверху — сохранить в галерею и отдать другой программе
export function PictureView({ chatId, entry, url, onClose }: Props) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const run = (action: () => Promise<unknown>) => () => void action().catch((err: Error) => toast(err.message))
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View testID="picture-view" style={[s.fill, { backgroundColor: c.overlayLightbox }]}>
        <Pressable accessibilityLabel={t('Закрыть')} style={s.fill} onPress={onClose}>
          <Image source={{ uri: url }} resizeMode="contain" style={s.fill} />
        </Pressable>
        <View style={[s.buttons, { top: insets.top + 6, right: insets.right + 8, backgroundColor: c.scrim }]}>
          <IconButton name="Share" label={t('Поделиться')} testID="picture-share" color={c.onDark} onPress={run(() => shareAttachment(chatId, entry))} />
          <IconButton name="Download" label={t('Сохранить в галерею')} testID="picture-save" color={c.onDark} onPress={run(() => saveAttachment(chatId, entry))} />
          <IconButton name="Close" label={t('Закрыть')} color={c.onDark} onPress={onClose} />
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  buttons: { position: 'absolute', flexDirection: 'row', borderRadius: 24 }
})
