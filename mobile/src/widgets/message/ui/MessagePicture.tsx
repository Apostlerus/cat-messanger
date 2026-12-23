import { useEffect, useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { loadPicture, type FeedEntry } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { Text, useColors } from '~/shared/ui'

// Картинка в ленте занимает не больше такого квадрата, пропорции сохраняются
const BOX = 260

interface Props {
  chatId: string
  entry: FeedEntry
  onOpen: (url: string) => void
  onLongPress: () => void
}

// Картинка внутри сообщения. Место под неё отведено сразу, по размерам из сообщения: лента не дёрнется
export function MessagePicture({ chatId, entry, onOpen, onLongPress }: Props) {
  const c = useColors()
  const image = entry.image!
  const [url, setUrl] = useState<string | null>(null)
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    if (image.state !== 'ready') return
    let alive = true
    loadPicture(chatId, entry).then(
      (value) => alive && setUrl(value),
      () => alive && setBroken(true)
    )
    return () => {
      alive = false
    }
  }, [chatId, entry.id, entry.pos, image.state])

  const scale = Math.min(1, BOX / image.width, BOX / image.height)
  const box = { width: Math.max(72, Math.round(image.width * scale)), height: Math.max(48, Math.round(image.height * scale)) }
  const bad = image.state === 'bad' || broken
  return (
    <View style={[s.frame, box, { backgroundColor: c.field }]}>
      {url !== null && !bad ? (
        <Pressable testID="message-picture" accessibilityRole="imagebutton" accessibilityLabel={t('Картинка')} onPress={() => onOpen(url)} onLongPress={onLongPress}>
          <Image source={{ uri: url }} style={box} resizeMode="cover" onError={() => setBroken(true)} />
        </Pressable>
      ) : (
        <Text size="xs" tone="muted" style={s.note}>
          {bad ? t('Картинку не удалось прочитать') : t('Картинка загружается, {size}', { size: formatSize(image.size) })}
        </Text>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  frame: { borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  note: { padding: 8, textAlign: 'center' }
})
