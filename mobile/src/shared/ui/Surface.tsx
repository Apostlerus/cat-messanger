import { type ReactNode } from 'react'
import { Dimensions, ScrollView, StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg'
import { KeyboardAvoidingView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@/shared/lang'
import { IconButton } from './Button'
import { Text } from './Text'
import { useColors } from './theme/theme'
import { radius, size } from './theme/tokens'

// Обои под лентой: перелив темы и сетка точек, как на компьютере
export function Wallpaper({ children, style, ...rest }: ViewProps) {
  const c = useColors()
  const { width, height } = useWindowDimensions()
  const screen = Dimensions.get('screen')
  const side = Math.max(height, screen.height)
  return (
    <View {...rest} style={[s.fill, { backgroundColor: c.wallpaper.stops[0][0] }, style]}>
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
      {children}
    </View>
  )
}

// Карточка посреди обоев: первый запуск и экран блокировки
export function CardPage({ children, testID }: { children: ReactNode; testID?: string }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <Wallpaper testID={testID}>
      <KeyboardAvoidingView behavior="padding" style={s.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.center, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
          <View style={[s.card, { backgroundColor: c.bg }]}>{children}</View>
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

// Обычный экран: полоса сверху и прокручиваемое содержимое, которое не прячется под клавиатурой
export function Page({ title, onBack, children, testID }: { title: string; onBack?: () => void; children: ReactNode; testID?: string }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View testID={testID} style={[s.fill, { backgroundColor: c.bg }]}>
      <Header title={title} onBack={onBack} />
      <KeyboardAvoidingView behavior="padding" style={s.fill}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
          {children}
        </ScrollView>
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
  card: { width: '100%', maxWidth: 480, alignSelf: 'center', borderRadius: radius.xl + 4, padding: 22, gap: 8, elevation: 4 },
  bar: { minHeight: size.bar, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4 },
  title: { flex: 1, marginLeft: 12 },
  content: { padding: 16, paddingTop: 8, width: '100%', maxWidth: 640, alignSelf: 'center' },
  notice: { padding: 14, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pill: { alignSelf: 'center', borderRadius: radius.l, paddingHorizontal: 11, paddingVertical: 4, marginVertical: 6, maxWidth: '88%' },
  code: { borderRadius: radius.s, padding: 10 }
})
