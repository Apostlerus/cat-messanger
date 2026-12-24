import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { type GestureResponderEvent, Pressable, type PressableProps, StyleSheet, View } from 'react-native'
import { Icon } from './icons/Icon'
import { type IconName } from './icons/drawings'
import { Text } from './Text'
import { useColors } from './theme/theme'
import { radius } from './theme/tokens'

interface Props extends Omit<PressableProps, 'children' | 'style'> {
  children: string
  variant?: 'primary' | 'soft' | 'danger' | 'dangerOutline'
  icon?: IconName
  // Во всю ширину
  block?: boolean
}

// Сколько миллисекунд только что появившаяся опасная кнопка не нажимается
const SETTLE_MS = 500

export function Button({ children, variant = 'primary', icon, block = false, disabled, onPress, ...rest }: Props) {
  const c = useColors()
  // Опасная кнопка часто встаёт на место той, которой её вызвали. Второе касание двойного нажатия пришлось бы уже на
  // неё, и вопрос «точно?» ничего бы не спросил
  const since = useRef(0)
  useLayoutEffect(() => {
    since.current = Date.now()
  }, [variant])
  const press = (evt: GestureResponderEvent) => {
    if (variant !== 'danger' || Date.now() - since.current >= SETTLE_MS) onPress?.(evt)
  }
  const look = {
    primary: { back: c.accentFill, text: c.onAccent },
    soft: { back: c.accentSoft, text: c.accent },
    danger: { back: c.danger, text: '#ffffff' },
    dangerOutline: { back: 'transparent', text: c.danger }
  }[variant]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityState={{ disabled: disabled === true }}
      disabled={disabled}
      android_ripple={{ color: c.shadow }}
      onPress={press}
      {...rest}
      style={[s.button, block && s.block, { backgroundColor: look.back, opacity: disabled ? 0.5 : 1 }, variant === 'dangerOutline' && { borderWidth: 1, borderColor: c.danger }]}
    >
      {icon !== undefined && <Icon name={icon} color={look.text} size={20} />}
      <Text weight="medium" style={{ color: look.text, textAlign: 'center' }}>
        {children}
      </Text>
    </Pressable>
  )
}

// Большая кнопка с пояснением под ней: выбор, который стоит объяснить
export function Choice({ children, hint, variant = 'primary', ...rest }: Props & { hint: string }) {
  return (
    <View style={s.choice}>
      <Button block variant={variant} {...rest}>
        {children}
      </Button>
      <Text size="s" tone="muted">
        {hint}
      </Text>
    </View>
  )
}

interface IconButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  name: IconName
  // Что делает кнопка: значок без слов его не скажет
  label: string
  color?: string
  filled?: boolean
  size?: number
}

export function IconButton({ name, label, color, filled = false, size = 48, disabled, ...rest }: IconButtonProps) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      android_ripple={{ color: c.shadow, borderless: true, radius: size / 2 }}
      {...rest}
      style={[s.round, { width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.4 : 1 }, filled && { backgroundColor: c.accentFill }]}
    >
      <Icon name={name} color={color ?? (filled ? c.onAccent : c.textMuted)} />
    </Pressable>
  )
}

interface RoundButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  name: IconName
  label: string
  // soft — обычная, scrim — она же поверх видео, accent — включено, danger — положить трубку, success — ответить
  tone: 'soft' | 'scrim' | 'accent' | 'danger' | 'success'
  size?: number
  // Подпись стоит поверх видео
  onVideo?: boolean
}

// Круглая кнопка с подписью: управление звонком
export function RoundButton({ name, label, tone, size = 58, onVideo = false, disabled, ...rest }: RoundButtonProps) {
  const c = useColors()
  const look = {
    soft: { back: c.field, icon: c.text },
    scrim: { back: c.scrim, icon: c.onDark },
    accent: { back: c.accentFill, icon: c.onAccent },
    danger: { back: c.danger, icon: c.onDark },
    success: { back: c.successFill, icon: c.onDark }
  }[tone]
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} {...rest} style={[s.called, { opacity: disabled ? 0.4 : 1 }]}>
      <View style={[s.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: look.back }]}>
        <Icon name={name} color={look.icon} size={Math.round(size * 0.45)} />
      </View>
      <Text size="2xs" tone={onVideo ? 'onDark' : 'muted'} numberOfLines={2} style={s.caption}>
        {label}
      </Text>
    </Pressable>
  )
}

// Ряд кнопок: не поместились — переходят на следующую строку
export const Row = ({ children }: { children: ReactNode }) => <View style={s.row}>{children}</View>

const s = StyleSheet.create({
  button: { minHeight: 46, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.l, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  block: { alignSelf: 'stretch' },
  choice: { alignSelf: 'stretch', gap: 6, marginTop: 14 },
  round: { alignItems: 'center', justifyContent: 'center' },
  called: { flex: 1, maxWidth: 96, alignItems: 'center', gap: 6 },
  caption: { textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 }
})
