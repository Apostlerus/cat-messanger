import { useState, type ReactNode } from 'react'
import { Dimensions, Image, ScrollView, StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native'
import { KeyboardAvoidingView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@/shared/lang'
import { IconButton } from './Button'
import { PaperFill } from './Paper'
import { Text } from './Text'
import { useColors, useTheme } from './theme/theme'
import { radius, size } from './theme/tokens'
import { useBottomInset } from './useBottomInset'

// Обои под лентой: фон темы, выбранный готовый или своя картинка, а в праздник вместо фона темы — праздничный
export function Wallpaper({ children, style, ...rest }: ViewProps) {
  const { colors: c, wallpaper, picture, paper } = useTheme()
  const { width, height } = useWindowDimensions()
  // Своя картинка, которая не открылась: вместо неё фон темы
  const [lost, setLost] = useState<string | null>(null)
  const own = wallpaper === 'custom' && picture !== null && picture !== lost ? picture : null
  const look = paper(wallpaper === 'custom' ? 'theme' : wallpaper)
  // По росту всего экрана: когда открывается клавиатура, рисунок под лентой стоит на месте
  const place = { width: Math.max(width, 1), height: Math.max(height, Dimensions.get('screen').height) }
  return (
    <View {...rest} style={[s.fill, { backgroundColor: look.sheen.stops[0][0] }, style]}>
      {own === null ? (
        <PaperFill paper={look} {...place} />
      ) : (
        <>
          <Image source={{ uri: own }} resizeMode="cover" fadeDuration={0} onError={() => setLost(own)} style={[s.under, place]} />
          <View pointerEvents="none" style={[s.under, place, { backgroundColor: c.wallpaperDim }]} />
        </>
      )}
      {children}
    </View>
  )
}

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

// Пометка у имени: «это устройство», «отозвано»
export function Badge({ children, tone = 'accent' }: { children: string; tone?: 'accent' | 'neutral' | 'warning' }) {
  const c = useColors()
  const look = { accent: { backgroundColor: c.accentSoft }, neutral: { backgroundColor: c.field }, warning: { borderWidth: 1, borderColor: c.warning } }[tone]
  return (
    <View style={[s.badge, look]}>
      <Text size="2xs" tone={tone === 'neutral' ? 'muted' : tone}>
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
  under: { position: 'absolute', top: 0, left: 0 },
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
  badge: { borderRadius: radius.m, paddingHorizontal: 8, paddingVertical: 1 },
  code: { borderRadius: radius.s, padding: 10 }
})
