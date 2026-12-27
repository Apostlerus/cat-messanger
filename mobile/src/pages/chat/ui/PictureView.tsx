import { Image, Modal, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { copyPicture, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { saveAttachment, shareAttachment } from '~/entities/message'
import { toast, ZoomView } from '~/shared/native'
import { IconButton, useColors } from '~/shared/ui'

interface Props {
  chatId: string
  entry: FeedEntry
  url: string
  onClose: () => void
}

// Картинка во весь экран: её увеличивают двумя пальцами или двойным нажатием. Закрывается нажатием, пока не увеличена, и
// кнопкой «Назад»; вверху — отдать другой программе, скопировать и сохранить в галерею
export function PictureView({ chatId, entry, url, onClose }: Props) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { width, height } = entry.image ?? { width: 0, height: 0 }
  const run = (action: () => Promise<unknown>) => () => void action().catch((err: Error) => toast(err.message))
  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <StatusBar barStyle="light-content" />
      <View testID="picture-view" style={[s.fill, { backgroundColor: c.overlayLightbox }]}>
        <ZoomView testID="picture-zoom" accessibilityLabel={t('Картинка')} picture={[width, height]} style={s.fill} onTap={onClose}>
          <Image source={{ uri: url }} resizeMode="contain" style={s.fill} />
        </ZoomView>
        <View style={[s.buttons, { top: insets.top + 6, right: insets.right + 8, backgroundColor: c.scrim }]}>
          <IconButton name="Share" label={t('Поделиться')} testID="picture-share" color={c.onDark} onPress={run(() => shareAttachment(chatId, entry))} />
          <IconButton name="Copy" label={t('Копировать картинку')} testID="picture-copy" color={c.onDark} onPress={run(() => copyPicture(chatId, entry).then(() => toast(t('Скопировано'))))} />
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
