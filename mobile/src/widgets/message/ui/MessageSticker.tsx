import { Image, Pressable, StyleSheet, View } from 'react-native'
import { usePicture, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { Text, useColors } from '~/shared/ui'

// Стикер в ленте занимает не больше такого квадрата: столько же, сколько встроенный. Уже LEAST он не бывает: внизу на
// нём стоит время
const BOX = 168
const LEAST = 96

interface Props {
  chatId: string
  entry: FeedEntry
  // Нажали: взять стикер себе или показать свои
  onPress: () => void
  onLongPress: () => void
}

// Свой стикер в сообщении (core/stickers.js): картинка без рамки и без пузыря, прозрачное в ней остаётся прозрачным
export function MessageSticker({ chatId, entry, onPress, onLongPress }: Props) {
  const c = useColors()
  const image = entry.image!
  const { state, url, spoil } = usePicture(chatId, entry)
  const scale = Math.min(1, BOX / image.width, BOX / image.height)
  const size = { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) }
  if (url === null) {
    return (
      <View style={[s.frame, { width: Math.max(LEAST, size.width), height: Math.max(LEAST, size.height), backgroundColor: c.field }]}>
        <Text size="xs" tone="muted" style={s.note}>
          {state === 'bad' ? t('Стикер не удалось прочитать') : t('Стикер загружается')}
        </Text>
      </View>
    )
  }
  return (
    <Pressable testID="message-sticker" accessibilityRole="imagebutton" accessibilityLabel={t('Стикер')} accessibilityHint={t('Добавить к себе или выбрать из своих')} onPress={onPress} onLongPress={onLongPress} style={s.sticker}>
      <Image source={{ uri: url }} style={size} resizeMode="contain" onError={spoil} />
    </Pressable>
  )
}

const s = StyleSheet.create({
  sticker: { minWidth: LEAST, alignItems: 'center' },
  frame: { borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  note: { padding: 8, textAlign: 'center' }
})
