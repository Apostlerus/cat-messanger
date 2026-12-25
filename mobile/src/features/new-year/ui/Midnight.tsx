import { useEffect, useMemo, useState } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { BURST_MS, burstPicture, BURSTS, LOOKS, RISE_MS, ROCKET, rocketPicture, SHOTS, type Shot } from '@/shared/newyear'
import { useTheme } from '~/shared/ui'
import { useShow } from '../model/useShow'

// Размеры вспышек рассчитаны на окно компьютера, а там чат примерно такой ширины. На телефоне они во столько же раз меньше
const WINDOW = 700

// Салют в полночь: лежит позади того, что стоит на экране. Во все остальные дни его нет
export function Midnight() {
  const since = useShow()
  // Салют снова виден с другого места: ракеты начинают заново, уже с него
  return since === null ? null : <Fireworks key={since} since={since} />
}

function Fireworks({ since }: { since: number }) {
  const { theme } = useTheme()
  const [place, setPlace] = useState<{ width: number; height: number } | null>(null)
  // Цвета — той темы, с которой салют начался
  const [pictures] = useState(() => Array.from({ length: BURSTS }, (_, kind) => burstPicture(kind, LOOKS[theme].bulbs)))
  return (
    <View style={s.sky} pointerEvents="none" importantForAccessibility="no-hide-descendants" testID="fireworks" onLayout={({ nativeEvent }) => setPlace(nativeEvent.layout)}>
      {place !== null && SHOTS.map((shot, i) => shot.burst + BURST_MS > since && <Rocket key={i} shot={shot} picture={pictures[i % BURSTS]} since={since} place={place} />)}
    </View>
  )
}

const TRAIL = rocketPicture()

function Rocket({ shot, picture, since, place }: { shot: Shot; picture: string; since: number; place: { width: number; height: number } }) {
  const [moves] = useState(() => ({ rise: new Animated.Value(0), open: new Animated.Value(0), fade: new Animated.Value(0) }))
  useEffect(() => {
    const move = (value: Animated.Value, duration: number, easing: (t: number) => number) => Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true })
    const after = (moment: number) => Animated.delay(Math.max(0, moment - since))
    const spread = Easing.bezier(0.12, 0.75, 0.3, 1)
    const run = Animated.parallel([
      Animated.sequence([after(shot.rise), move(moves.rise, RISE_MS, Easing.bezier(0.2, 0.6, 0.4, 1))]),
      Animated.sequence([after(shot.burst), move(moves.open, BURST_MS * 0.52, spread), move(moves.fade, BURST_MS * 0.48, spread)])
    ])
    run.start()
    return () => run.stop()
  }, [moves, shot, since])

  const { rise, open, fade } = moves
  const size = shot.size * Math.min(1, place.width / WINDOW)
  const [left, top] = [(place.width * shot.x) / 100, (place.height * shot.y) / 100]
  const style = useMemo(
    () => ({
      rocket: {
        opacity: rise.interpolate({ inputRange: [0, 0.35, 0.97, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [place.height - top, 0] }) }]
      },
      burst: {
        opacity: Animated.multiply(open.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 1, 1] }), fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })),
        transform: [
          { translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }) },
          { scale: Animated.multiply(open.interpolate({ inputRange: [0, 1], outputRange: [0.04, 1] }), fade.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] })) }
        ]
      }
    }),
    [rise, open, fade, place.height, top]
  )
  return (
    <>
      <Animated.View style={[s.shot, { left: left - ROCKET[0] / 2, top }, style.rocket]}>
        <SvgXml xml={TRAIL} width={ROCKET[0]} height={ROCKET[1]} />
      </Animated.View>
      <Animated.View style={[s.shot, { left: left - size / 2, top: top - size / 2 }, style.burst]}>
        <SvgXml xml={picture} width={size} height={size} />
      </Animated.View>
    </>
  )
}

const s = StyleSheet.create({
  sky: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  shot: { position: 'absolute' }
})
