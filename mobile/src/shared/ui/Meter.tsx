import { StyleSheet, View } from 'react-native'
import { useColors } from './theme/theme'

// Полоска «сколько сделано»: value от 0 до 1
export function Meter({ label, value }: { label: string; value: number }) {
  const c = useColors()
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100)
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }} style={[s.track, { backgroundColor: c.field }]}>
      <View style={[s.done, { width: `${percent}%`, backgroundColor: c.accentFill }]} />
    </View>
  )
}

const s = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginVertical: 8 },
  done: { height: '100%' }
})
