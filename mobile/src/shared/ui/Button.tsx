import { type ReactNode } from 'react'
import { Pressable, type PressableProps, StyleSheet, View } from 'react-native'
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

export function Button({ children, variant = 'primary', icon, block = false, disabled, ...rest }: Props) {
  const c = useColors()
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

// Ряд кнопок: не поместились — переходят на следующую строку
export const Row = ({ children }: { children: ReactNode }) => <View style={s.row}>{children}</View>

const s = StyleSheet.create({
  button: { minHeight: 46, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.l, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  block: { alignSelf: 'stretch' },
  choice: { alignSelf: 'stretch', gap: 6, marginTop: 14 },
  round: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 10 }
})
