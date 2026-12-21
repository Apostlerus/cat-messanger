import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { Text } from './Text'
import { useColors } from './theme/theme'

interface Props {
  // Имя сайта, заголовок страницы и её описание; пустого не видно
  site: string
  title: string
  text: string
  // Картинка со страницы: место под неё отводится по размерам раньше, чем придёт она сама (url === null)
  image: { url: string | null; width: number; height: number } | null
  onOpen: () => void
  onLongPress?: () => void
  testID?: string
}

// Уже этой картинка стоит справа маленькой, шире — под текстом во всю карточку
const WIDE = 300

// Карточка страницы под сообщением: сайт, заголовок, описание и картинка. Нажимается вся
export function LinkCard({ site, title, text, image, onOpen, onLongPress, testID }: Props) {
  const c = useColors()
  const [broken, setBroken] = useState(false)
  const wide = image !== null && image.width >= WIDE
  const shape = wide ? [s.picture, { aspectRatio: Math.max(0.8, image.width / image.height) }] : s.thumb
  return (
    <Pressable testID={testID} accessibilityRole="link" accessibilityLabel={[site, title].filter(Boolean).join(', ')} onPress={onOpen} onLongPress={onLongPress} style={[s.card, { borderLeftColor: c.accent, backgroundColor: c.accentSoft }]}>
      <View style={s.line}>
        <View style={s.words}>
          <Text size="s" weight="medium" tone="accent" numberOfLines={1}>
            {site}
          </Text>
          {title !== '' && (
            <Text size="s" weight="bold" numberOfLines={2}>
              {title}
            </Text>
          )}
          {text !== '' && (
            <Text size="s" numberOfLines={3}>
              {text}
            </Text>
          )}
        </View>
        {image !== null && !broken && !wide && <View style={[shape, { backgroundColor: c.field }]}>{image.url !== null && <Image source={{ uri: image.url }} style={s.fill} onError={() => setBroken(true)} />}</View>}
      </View>
      {image !== null && !broken && wide && <View style={[shape, { backgroundColor: c.field }]}>{image.url !== null && <Image source={{ uri: image.url }} style={s.fill} resizeMode="cover" onError={() => setBroken(true)} />}</View>}
    </Pressable>
  )
}

const s = StyleSheet.create({
  card: { width: 270, maxWidth: '100%', borderLeftWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, gap: 6, marginTop: 2 },
  line: { flexDirection: 'row', gap: 8 },
  words: { flex: 1 },
  picture: { width: '100%', borderRadius: 6, overflow: 'hidden' },
  thumb: { width: 56, height: 56, borderRadius: 6, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' }
})
