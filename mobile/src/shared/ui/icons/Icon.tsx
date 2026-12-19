import { SvgXml } from 'react-native-svg'
import { DRAWINGS, type IconName } from './drawings'

// Значок из общего с компьютером набора
export function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  return <SvgXml xml={DRAWINGS[name]} color={color} width={size} height={size} />
}
