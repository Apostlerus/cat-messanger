import { memo } from 'react'
import { StyleSheet } from 'react-native'
import Svg, { Defs, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg'
import { type Paper } from './theme/theme'
import { type Sheen } from './theme/papers'

interface Props {
  paper: Paper
  width: number
  height: number
}

// Фон чата на всё своё место: перелив и поверх него рисунок. Таким его рисует и CSS на компьютере
export const PaperFill = memo(function PaperFill({ paper: { sheen, drawing }, width, height }: Props) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Gradient sheen={sheen} width={width} height={height} />
        {drawing !== null && (
          <Pattern id="drawing" width={drawing.tile[0]} height={drawing.tile[1]} patternUnits="userSpaceOnUse">
            {drawing.line === undefined ? <Path d={drawing.d} fill={drawing.color} /> : <Path d={drawing.d} fill="none" stroke={drawing.color} strokeWidth={drawing.line} strokeLinecap="round" strokeLinejoin="round" />}
          </Pattern>
        )}
      </Defs>
      <Rect width="100%" height="100%" fill="url(#sheen)" />
      {drawing !== null && <Rect width="100%" height="100%" fill="url(#drawing)" />}
    </Svg>
  )
})

function Gradient({ sheen, width, height }: { sheen: Sheen; width: number; height: number }) {
  const stops = sheen.stops.map(([color, at], i) => <Stop key={i} offset={at} stopColor={color} />)
  if (sheen.from !== undefined) {
    // Круги вытянуты по месту, и крайний цвет приходится на самый дальний угол: ellipse at … у CSS
    const [x, y] = sheen.from
    const reach = (at: number, whole: number) => Math.max(at, 1 - at) * whole * Math.SQRT2
    return (
      <RadialGradient id="sheen" gradientUnits="userSpaceOnUse" cx={x * width} cy={y * height} rx={reach(x, width)} ry={reach(y, height)}>
        {stops}
      </RadialGradient>
    )
  }
  // Перелив под углом: крайние цвета приходятся ровно на углы места
  const turn = ((sheen.angle ?? 180) * Math.PI) / 180
  const half = (Math.abs(width * Math.sin(turn)) + Math.abs(height * Math.cos(turn))) / 2
  const [x, y, dx, dy] = [width / 2, height / 2, Math.sin(turn) * half, -Math.cos(turn) * half]
  return (
    <LinearGradient id="sheen" gradientUnits="userSpaceOnUse" x1={x - dx} y1={y - dy} x2={x + dx} y2={y + dy}>
      {stops}
    </LinearGradient>
  )
}
