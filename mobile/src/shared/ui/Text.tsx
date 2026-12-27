import { Text as Native, type TextProps } from 'react-native'
import { font, useColors } from './theme/theme'
import { type fontSize } from './theme/tokens'

interface Props extends TextProps {
  size?: keyof typeof fontSize
  tone?: 'normal' | 'muted' | 'accent' | 'danger' | 'warning' | 'onDark'
  weight?: 'normal' | 'medium' | 'bold'
}

const WEIGHTS = { normal: '400', medium: '500', bold: '600' } as const

// Текст: размер, оттенок и насыщенность из набора, как у компьютера
export function Text({ size = 'm', tone = 'normal', weight = 'normal', style, ...rest }: Props) {
  const c = useColors()
  const color = { normal: c.text, muted: c.textMuted, accent: c.accent, danger: c.danger, warning: c.warning, onDark: c.onDark }[tone]
  return <Native {...rest} style={[{ color, fontSize: font(size), fontWeight: WEIGHTS[weight] }, style]} />
}

// Подсвеченное место внутри текста: найденное поиском. Шрифт и размер — как у текста вокруг. strong — то, к которому перешли
export function Mark({ strong = false, children }: { strong?: boolean; children: string }) {
  const c = useColors()
  return <Native style={strong ? { backgroundColor: c.foundCurrent, color: c.onFoundCurrent } : { backgroundColor: c.found }}>{children}</Native>
}

export const Title = (props: Props) => <Text size="3xl" weight="bold" accessibilityRole="header" {...props} />
export const Heading = (props: Props) => <Text size="l" weight="bold" accessibilityRole="header" {...props} style={[{ marginTop: 20, marginBottom: 6 }, props.style]} />
// Отказ: читается вслух сразу, как появился
export const ErrorText = (props: Props) => <Text tone="danger" size="s" accessibilityLiveRegion="polite" {...props} />
