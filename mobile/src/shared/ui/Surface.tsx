import { memo, useState, type ReactNode } from 'react'
import { Dimensions, ScrollView, StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg'
import { KeyboardAvoidingView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@/shared/lang'
import { IconButton } from './Button'
import { Text } from './Text'
import { useColors, useTheme, type Backdrop } from './theme/theme'
import { radius, size } from './theme/tokens'
import { useBottomInset } from './useBottomInset'

// Обои под лентой: перелив темы и сетка точек, как на компьютере, а в праздник — праздничный фон
export function Wallpaper({ children, style, ...rest }: ViewProps) {
  const { colors: c, backdrop } = useTheme()
  const { width, height } = useWindowDimensions()
  const screen = Dimensions.get('screen')
  const side = Math.max(height, screen.height)
  return (
    <View {...rest} style={[s.fill, { backgroundColor: (backdrop ?? c.wallpaper).stops[0][0] }, style]}>
      {backdrop !== null ? (
        <Festive backdrop={backdrop} width={Math.max(width, 1)} height={side} />
      ) : (
        <Svg width={Math.max(width, 1)} height={side} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id="theme" x1="0" y1="0" x2="1" y2="1">
              {c.wallpaper.stops.map(([color, at]) => (
                <Stop key={at} offset={at} stopColor={color} />
              ))}
            </LinearGradient>
            <Pattern id="dots" width={22} height={22} patternUnits="userSpaceOnUse">
              <Circle cx={11} cy={11} r={1.6} fill={c.wallpaperDot} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#theme)" />
          <Rect width="100%" height="100%" fill="url(#dots)" />
        </Svg>
      )}
      {children}
    </View>
  )
}

const Festive = memo(function Festive({ backdrop, width, height }: { backdrop: Backdrop; width: number; height: number }) {
  const { angle, stops, line, ink, stroke, tile } = backdrop
  // Перелив идёт под углом, и крайние цвета приходятся ровно на углы места: так его считает и CSS
  const turn = (angle * Math.PI) / 180
  const reach = (Math.abs(width * Math.sin(turn)) + Math.abs(height * Math.cos(turn))) / 2
  const [x, y, dx, dy] = [width / 2, height / 2, Math.sin(turn) * reach, -Math.cos(turn) * reach]
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="sky" gradientUnits="userSpaceOnUse" x1={x - dx} y1={y - dy} x2={x + dx} y2={y + dy}>
          {stops.map(([color, at]) => (
            <Stop key={at} offset={at} stopColor={color} />
          ))}
        </LinearGradient>
        <Pattern id="drawing" width={tile[0]} height={tile[1]} patternUnits="userSpaceOnUse">
          <Path d={line} fill="none" stroke={ink.color} strokeOpacity={ink.opacity} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#sky)" />
      <Rect width="100%" height="100%" fill="url(#drawing)" />
    </Svg>
  )
})

interface CardPageProps {
  children: ReactNode
  // Что лежит на обоях под карточкой
  behind?: ReactNode
  // Что стоит прямо над карточкой. free — сколько там места по высоте: с открытой клавиатурой его почти нет
  above?: (free: number) => ReactNode
  testID?: string
}

// Карточка посреди обоев: первый запуск и экран блокировки
export function CardPage({ children, behind, above, testID }: CardPageProps) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const [place, setPlace] = useState(0)
  const [card, setCard] = useState(0)
  const [top, bottom] = [insets.top + 16, insets.bottom + 16]
  return (
    <Wallpaper testID={testID}>
      {behind}
      <KeyboardAvoidingView behavior="padding" style={s.fill}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          onLayout={({ nativeEvent }) => setPlace(nativeEvent.layout.height)}
          contentContainerStyle={[s.center, s.upwards, { paddingTop: top, paddingBottom: bottom, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}
        >
          {/* Карточка с тенью рисуется поверх соседей. Своё место вокруг неё нужно, чтобы стоящее над ней могло на неё опереться */}
          <View collapsable={false} style={s.place} onLayout={({ nativeEvent }) => setCard(nativeEvent.layout.height)}>
            <View style={[s.card, { backgroundColor: c.bg }]}>{children}</View>
          </View>
          {above !== undefined && place > 0 && card > 0 && above(place - card - top - bottom)}
        </ScrollView>
      </KeyboardAvoidingView>
    </Wallpaper>
  )
}

// Телефон на боку: сбоку встают кнопки Android или вырез камеры, и под ними ничего не нажать. Всё внутри их обходит.
// Отступы сверху и снизу каждый экран ставит себе сам
export function Sides({ children }: { children: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return <View style={[s.fill, { paddingLeft: insets.left, paddingRight: insets.right, backgroundColor: c.bg }]}>{children}</View>
}

// Во сколько раз растёт под крупным шрифтом то, что стоит в шапке. Дальше имя и кнопки перестали бы помещаться рядом
export const BAR_GROWTH = 1.5

// Верхняя полоса экрана: назад, заголовок и кнопки справа. Не поместился заголовок в строку — полоса выше
export function Header({ title, onBack, left, children, middle }: { title?: string; onBack?: () => void; left?: ReactNode; middle?: ReactNode; children?: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: c.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
      <View style={s.bar}>
        {onBack !== undefined && <IconButton name="Back" label={t('Назад')} testID="back" color={c.text} onPress={onBack} />}
        {left}
        {middle ?? (
          <Text size="2xl" weight="bold" numberOfLines={2} maxFontSizeMultiplier={BAR_GROWTH} style={s.title} accessibilityRole="header">
            {title}
          </Text>
        )}
        {children}
      </View>
    </View>
  )
}

// Обычный экран: полоса сверху и прокручиваемое содержимое, которое не прячется под клавиатурой. footer — кнопка внизу:
// стоит на месте, каким бы длинным ни был экран
export function Page({ title, onBack, children, footer, testID }: { title: string; onBack?: () => void; children: ReactNode; footer?: ReactNode; testID?: string }) {
  const c = useColors()
  const bottom = useBottomInset()
  return (
    <View testID={testID} style={[s.fill, { backgroundColor: c.bg }]}>
      <Header title={title} onBack={onBack} />
      <KeyboardAvoidingView behavior="padding" style={s.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: footer === undefined ? bottom + 24 : 24 }]}>
          {children}
        </ScrollView>
        {footer !== undefined && (
          <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
            <View style={[s.foot, { paddingBottom: bottom + 10 }]}>{footer}</View>
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  )
}

// Сообщение во всю ширину: приглашение, отказ, подсказка
export function Notice({ children, tone = 'normal', testID }: { children: ReactNode; tone?: 'normal' | 'accent'; testID?: string }) {
  const c = useColors()
  return (
    <View testID={testID} style={[s.notice, { backgroundColor: c.bg, borderColor: c.border }]}>
      {tone === 'accent' && <View style={[StyleSheet.absoluteFill, { backgroundColor: c.accentSoft }]} />}
      {children}
    </View>
  )
}

// Надпись поверх обоев
export function Pill({ children }: { children: string }) {
  const c = useColors()
  return (
    <View style={[s.pill, { backgroundColor: c.service }]}>
      <Text size="xs" weight="medium" tone="onDark" style={{ textAlign: 'center' }}>
        {children}
      </Text>
    </View>
  )
}

// Длинная строка, которую копируют целиком: адрес, приглашение
export function Code({ children, testID }: { children: string; testID?: string }) {
  const c = useColors()
  return (
    <View style={[s.code, { backgroundColor: c.field }]}>
      <Text selectable size="s" testID={testID} style={{ fontFamily: 'monospace' }}>
        {children}
      </Text>
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { flexGrow: 1, justifyContent: 'center' },
  // Снизу вверх: что нарисовано позже, то и лежит поверх
  upwards: { flexDirection: 'column-reverse', alignItems: 'center' },
  place: { width: '100%' },
  card: { width: '100%', maxWidth: 480, alignSelf: 'center', borderRadius: radius.xl + 4, padding: 22, gap: 8, elevation: 4 },
  bar: { minHeight: size.bar, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4 },
  title: { flex: 1, marginLeft: 12 },
  content: { padding: 16, paddingTop: 8, width: '100%', maxWidth: 640, alignSelf: 'center' },
  foot: { gap: 6, paddingTop: 10, paddingHorizontal: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  notice: { padding: 14, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pill: { alignSelf: 'center', borderRadius: radius.l, paddingHorizontal: 11, paddingVertical: 4, marginVertical: 6, maxWidth: '88%' },
  code: { borderRadius: radius.s, padding: 10 }
})
