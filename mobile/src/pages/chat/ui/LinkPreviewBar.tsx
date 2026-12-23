import { Image, StyleSheet, View } from 'react-native'
import { type PreviewDraft } from '@/entities/message'
import { t } from '@/shared/lang'
import { IconButton, Text, useColors } from '~/shared/ui'

// Полоска над полем ввода: какое превью ссылки уйдёт вместе с сообщением
export function LinkPreviewBar({ preview, onRefuse }: { preview: PreviewDraft; onRefuse: () => void }) {
  const c = useColors()
  return (
    <View style={[s.bar, { borderColor: c.border }]} testID="link-preview">
      {preview.image !== null && <Image source={{ uri: 'data:image/jpeg;base64,' + preview.image.data }} style={[s.thumb, { backgroundColor: c.field }]} />}
      <View style={s.words}>
        <Text size="s" weight="medium" numberOfLines={1}>
          {preview.title === '' ? t('Картинка') : preview.title}
        </Text>
        <Text size="s" tone="muted" numberOfLines={1}>
          {preview.text === '' ? preview.url : preview.text}
        </Text>
      </View>
      <IconButton name="Close" label={t('Отправить без превью')} testID="link-preview-refuse" onPress={onRefuse} />
    </View>
  )
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 44, height: 44, borderRadius: 8 },
  words: { flex: 1 }
})
