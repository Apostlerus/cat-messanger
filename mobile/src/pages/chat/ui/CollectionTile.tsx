import { useEffect, useState } from 'react'
import { Image, Pressable, StyleSheet } from 'react-native'
import { loadOwn, type CollectionKind, type OwnPicture } from '@/entities/message'
import { t } from '@/shared/lang'
import { useColors } from '~/shared/ui'

interface Props {
  kind: CollectionKind
  one: OwnPicture
  side: number
  // Отмечена среди остальных
  selected?: boolean
  // Отправить; нет — на неё можно только посмотреть
  onPress?: () => void
  // Убрать из своих
  onLongPress?: () => void
}

// Одна своя гифка или стикер. Гифка заполняет плитку, а стикер виден целиком, и прозрачное в нём остаётся прозрачным
export function CollectionTile({ kind, one, side, selected = false, onPress, onLongPress }: Props) {
  const c = useColors()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    loadOwn(one).then(
      (next) => alive && setUrl(next),
      () => {}
    )
    return () => {
      alive = false
    }
  }, [one])
  const gif = kind === 'gifs'
  return (
    <Pressable
      testID={(gif ? 'gif-' : 'own-sticker-') + one.id}
      accessibilityRole="button"
      accessibilityLabel={gif ? t('Отправить гифку') : t('Отправить стикер')}
      accessibilityHint={onLongPress === undefined ? undefined : gif ? t('Долгое нажатие — убрать из гифок') : t('Долгое нажатие — убрать из стикеров')}
      accessibilityState={{ selected }}
      disabled={onPress === undefined}
      android_ripple={gif ? undefined : { color: c.shadow }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[s.tile, { width: side - 6, height: side - 6 }, !gif && s.sticker, (gif || selected) && { backgroundColor: c.accentSoft }]}
    >
      {url !== null && <Image source={{ uri: url }} style={s.picture} resizeMode={gif ? 'cover' : 'contain'} />}
    </Pressable>
  )
}

const s = StyleSheet.create({
  tile: { margin: 3, borderRadius: 10, overflow: 'hidden' },
  sticker: { padding: 4 },
  picture: { width: '100%', height: '100%' }
})
