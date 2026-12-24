import { Image, StyleSheet, View, type ImageStyle } from 'react-native'
import { Icon } from './icons/Icon'
import { type IconName } from './icons/drawings'
import { Text } from './Text'
import { useColors } from './theme/theme'

export type Presence = 'online' | 'away' | 'busy' | 'dnd'

interface Photo {
  url: string
  width: number
  height: number
  crop: { x: number; y: number; side: number } | null
}

interface Props {
  // От чего зависит цвет: у одного и того же зерна цвет всегда один. null — цвет по умолчанию
  seed: string | null
  name: string
  size?: number
  photo?: Photo | null
  state?: Presence | null
  // Значок вместо букв: кружок не человека, а места («Сохранённые»)
  icon?: IconName
}

// Цвет человека: тот же расчёт, что на компьютере (renderer/src/shared/ui/lib/hue.ts)
export function hue(seed: string | null): number {
  if (seed === null) return 210
  let sum = 0
  for (let i = 0; i < seed.length; i++) sum = (sum * 31 + seed.charCodeAt(i)) % 360
  return sum
}

// Те же буквы, что на компьютере (renderer/src/shared/ui/Avatar/Avatar.tsx)
function letters(name: string, seed: string | null): string {
  const firsts = name.split(' ').flatMap((word) => word.match(/[\p{L}\p{N}]/u) ?? [])
  if (firsts.length > 0) return firsts.slice(0, 2).join('').toUpperCase()
  const [sign] = Array.from(name.trim())
  if (sign !== undefined) return sign
  return seed === null ? '?' : seed.slice(0, 2).toUpperCase()
}

// Где стоит картинка, чтобы в кружок попал выбранный квадрат
function placed({ width, height, crop }: Photo, size: number): ImageStyle {
  if (crop === null) return { width: size, height: size }
  const k = size / crop.side
  return { position: 'absolute', left: -crop.x * k, top: -crop.y * k, width: width * k, height: height * k }
}

// Кружок человека: фотография, а без неё — цвет от адреса и буквы от имени. Точка внизу справа — его состояние
export function Avatar({ seed, name, size = 50, photo = null, state = null, icon }: Props) {
  const c = useColors()
  const tone = hue(seed)
  const dot = Math.max(10, Math.round(size * 0.26))
  const round = { width: size, height: size, borderRadius: size / 2 }
  const presence = state === null ? null : { online: c.presenceOnline, away: c.presenceAway, busy: c.presenceBusy, dnd: c.presenceDnd }[state]
  return (
    <View style={{ width: size, height: size }} importantForAccessibility="no-hide-descendants">
      <View
        style={[
          s.circle,
          round,
          icon !== undefined
            ? { backgroundColor: c.accentFill }
            : { backgroundColor: `hsl(${tone}, 58%, 50%)`, experimental_backgroundImage: `linear-gradient(180deg, hsl(${tone}, 62%, 62%), hsl(${tone}, 58%, 46%))` }
        ]}
      >
        {icon !== undefined ? (
          <Icon name={icon} color={c.onAccent} size={Math.round(size / 2)} />
        ) : photo !== null ? (
          <Image source={{ uri: photo.url }} style={placed(photo, size)} />
        ) : (
          <Text weight="bold" allowFontScaling={false} style={{ color: '#ffffff', fontSize: Math.round(size * 0.38) }}>
            {letters(name, seed)}
          </Text>
        )}
      </View>
      {presence !== null && <View style={[s.dot, { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: presence, borderColor: c.bg }]} />}
    </View>
  )
}

const s = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  dot: { position: 'absolute', right: 0, bottom: 0, borderWidth: 2 }
})
