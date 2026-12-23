import { Image, Pressable, StyleSheet, View } from 'react-native'
import { STICKERS, type Sticker, type StickerSet } from '@/entities/message'
import { art } from '~/shared/art'
import { useColors } from '~/shared/ui'

interface Props {
  set: StickerSet
  // Сколько места по ширине: от него зависит, сколько стикеров в ряду
  width: number
  // Этот стикер отмечен
  current?: string
  onPick: ((sticker: Sticker) => void) | null
}

// Стикеры одного набора сеткой: в панели под полем ввода и в наборе, открытом из переписки
export function StickerGrid({ set, width, current, onPick }: Props) {
  const c = useColors()
  const side = Math.floor(width / Math.max(4, Math.floor(width / 96)))
  return (
    <View style={s.grid}>
      {STICKERS.filter((one) => one.set === set).map((one) => (
        <Pressable
          key={one.id}
          testID={'sticker-' + one.id}
          accessibilityRole="button"
          accessibilityLabel={one.label}
          accessibilityState={{ selected: one.id === current }}
          disabled={onPick === null}
          android_ripple={{ color: c.shadow }}
          onPress={() => onPick?.(one)}
          style={[{ width: side, height: side, padding: 6 }, one.id === current && { backgroundColor: c.accentSoft, borderRadius: 10 }]}
        >
          <Image source={art(one.url)} style={s.sticker} />
        </Pressable>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  sticker: { width: '100%', height: '100%' }
})
