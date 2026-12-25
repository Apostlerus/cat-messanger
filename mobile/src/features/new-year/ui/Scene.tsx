import { memo, useMemo, type ReactNode } from 'react'
import { Animated, Dimensions, StyleSheet, useWindowDimensions, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { DRIFT, driftTile, flakes, GARLAND, garlandTile, GLOW_HEIGHT, glowTile, LOOKS, SNOW, SWAY, TURNS, useNewYear, type Look, type SnowLayer } from '@/shared/newyear'
import { useTheme } from '~/shared/ui'
import { fallOf, glowOf, swayOf } from '../lib/flight'
import { useFlight } from '../model/useFlight'
import { Midnight } from './Midnight'

// Место с обоями, где в новогодние дни зима: снег, сугроб, гирлянда, а в полночь и салют. Всё это лежит позади
// содержимого и нажатий не ловит
export function Scene({ children }: { children: ReactNode }) {
  return (
    <View style={s.scene}>
      <Winter lights />
      {children}
    </View>
  )
}

interface Props {
  // Гирлянда наверху и салют. Под замком и при первом запуске их нет, зато сугроб повыше
  lights?: boolean
}

export function Winter({ lights = false }: Props) {
  const { look } = useNewYear()
  return look ? <Layers lights={lights} /> : null
}

function Layers({ lights }: Required<Props>) {
  const { theme } = useTheme()
  const { snow } = useNewYear()
  const { width, height } = useWindowDimensions()
  const { flight, started } = useFlight()
  const look = LOOKS[theme]
  // С клавиатурой место становится ниже, но снег рассчитан на весь экран и заново не рисуется
  const tall = Math.max(height, Dimensions.get('screen').height)
  return (
    <View style={s.winter} pointerEvents="none" importantForAccessibility="no-hide-descendants" testID="winter">
      {snow && started && SNOW.map((layer) => <Snow key={layer.size} layer={layer} strength={look.snow} flight={flight} width={width} height={tall} />)}
      {lights && <Midnight />}
      <Drift colors={look.drift} width={width} height={lights ? 58 : 84} />
      {lights && <Garland look={look} flight={flight} width={width} />}
    </View>
  )
}

// Слой снега выше экрана на весь свой путь: когда он опустится, сверху не останется пустого места
const Snow = memo(function Snow({ layer, strength, flight, width, height }: { layer: SnowLayer; strength: number; flight: Animated.Value; width: number; height: number }) {
  const fall = fallOf(layer)
  const place = { width: width + 2 * SWAY, height: height + fall }
  const color = `rgba(255, 255, 255, ${layer.opacity * strength})`
  const drawn = []
  for (let left = 0; left < place.width; left += layer.size)
    for (let top = 0; top < place.height; top += layer.size)
      for (const { x, y, r } of flakes(layer))
        if (left + x < place.width && top + y < place.height)
          drawn.push(<View key={drawn.length} style={{ position: 'absolute', left: left + x - r, top: top + y - r, width: 2 * r, height: 2 * r, borderRadius: r, backgroundColor: color }} />)
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: -SWAY,
        top: -fall,
        ...place,
        opacity: flight.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 1, 1] }),
        transform: [{ translateX: flight.interpolate(swayOf(layer)) }, { translateY: flight.interpolate({ inputRange: [0, 1], outputRange: [0, fall] }) }]
      }}
    >
      {drawn}
    </Animated.View>
  )
})

// Одинаковые рисунки в ряд, пока не закроют всю ширину
function Tiles({ xml, count, width, height }: { xml: string; count: number; width: number; height: number }) {
  return Array.from({ length: count }, (_, i) => <SvgXml key={i} xml={xml} width={width} height={height} />)
}

// Сугроб сдвинут: в узком экране видна та его часть, где волна поднимается
const DRIFT_SHIFT = 210

const Drift = memo(function Drift({ colors, width, height }: { colors: Look['drift']; width: number; height: number }) {
  const xml = useMemo(() => driftTile(colors), [colors])
  return (
    <View style={[s.row, { left: -DRIFT_SHIFT, bottom: 0 }]}>
      <Tiles xml={xml} count={Math.ceil((width + DRIFT_SHIFT) / DRIFT[0])} width={DRIFT[0]} height={height} />
    </View>
  )
})

const Garland = memo(function Garland({ look, flight, width }: { look: Look; flight: Animated.Value; width: number }) {
  const wire = useMemo(() => garlandTile(look.wire, look.bulbs), [look])
  const lights = useMemo(() => TURNS.map((turn) => glowTile(turn, look.glow, look.bulbs)), [look])
  const count = Math.ceil(width / GARLAND[0])
  return (
    <>
      <View style={[s.row, s.top]}>
        <Tiles xml={wire} count={count} width={GARLAND[0]} height={GARLAND[1]} />
      </View>
      {TURNS.map((turn) => (
        <Animated.View key={turn} style={[s.row, s.top, { opacity: flight.interpolate(glowOf(turn)) }]}>
          <Tiles xml={lights[turn]} count={count} width={GARLAND[0]} height={GLOW_HEIGHT} />
        </Animated.View>
      ))}
    </>
  )
})

const s = StyleSheet.create({
  scene: { flex: 1 },
  winter: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  row: { position: 'absolute', flexDirection: 'row' },
  top: { left: 0, top: 0 }
})
