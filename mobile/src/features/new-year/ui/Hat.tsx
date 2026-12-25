import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { HAT_SIZE, santaHat, useNewYear } from '@/shared/newyear'

const WIDTH = 30
// С крупным шрифтом название стоит выше, и шапка побольше залезла бы на часы Android
const GROWTH = 1.2

// Новогодняя шапка на первой букве названия. Стоит внутри того же места, что и само название
export function Hat() {
  const { look } = useNewYear()
  const { fontScale } = useWindowDimensions()
  if (!look) return null
  const width = WIDTH * Math.min(Math.max(fontScale, 1), GROWTH)
  return (
    <View style={[s.hat, { left: width * -0.27, top: width * -0.28 }]} pointerEvents="none" importantForAccessibility="no-hide-descendants" testID="new-year-hat">
      <SvgXml xml={picture()} width={width} height={(width * HAT_SIZE[1]) / HAT_SIZE[0]} />
    </View>
  )
}

let ready: string | null = null
const picture = () => (ready ??= santaHat())

const s = StyleSheet.create({
  hat: { position: 'absolute', transform: [{ rotate: '-12deg' }] }
})
