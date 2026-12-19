import { type ReactNode } from 'react'
import { Pressable, type PressableProps, StyleSheet, Switch, View } from 'react-native'
import { Icon } from './icons/Icon'
import { type IconName } from './icons/drawings'
import { Text } from './Text'
import { useColors } from './theme/theme'

interface RowProps extends Omit<PressableProps, 'children' | 'style'> {
  icon?: IconName
  label: string
  // Строка помельче под названием
  note?: string
  trailing?: ReactNode
  tone?: 'normal' | 'danger'
}

// Пункт меню или настройка: значок, название и то, что справа
export function MenuRow({ icon, label, note, trailing, tone = 'normal', disabled, ...rest }: RowProps) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" disabled={disabled} android_ripple={{ color: c.shadow }} {...rest} style={[s.row, { opacity: disabled ? 0.45 : 1 }]}>
      {icon !== undefined && <Icon name={icon} color={tone === 'danger' ? c.danger : c.textMuted} />}
      <View style={s.grow}>
        <Text tone={tone}>{label}</Text>
        {note !== undefined && (
          <Text size="s" tone="muted">
            {note}
          </Text>
        )}
      </View>
      {trailing}
    </Pressable>
  )
}

// Строка с переключателем: нажимается вся
export function SwitchRow({ label, note, value, onChange, testID }: { label: string; note?: string; value: boolean; onChange: (value: boolean) => void; testID?: string }) {
  const c = useColors()
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} android_ripple={{ color: c.shadow }} onPress={() => onChange(!value)} style={s.row}>
      <View style={s.grow}>
        <Text>{label}</Text>
        {note !== undefined && (
          <Text size="s" tone="muted">
            {note}
          </Text>
        )}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch value={value} trackColor={{ true: c.accentFill, false: c.border }} thumbColor="#ffffff" />
      </View>
    </Pressable>
  )
}

// Выбор одного из нескольких: у выбранного галочка
export const OptionRow = ({ selected, ...rest }: RowProps & { selected: boolean }) => {
  const c = useColors()
  return <MenuRow {...rest} accessibilityState={{ selected }} trailing={selected ? <Icon name="Check" color={c.accent} /> : undefined} />
}

// Сколько ждёт: число в кружке
export function Counter({ children, quiet = false, testID }: { children: string; quiet?: boolean; testID?: string }) {
  const c = useColors()
  return (
    <View testID={testID} style={[s.counter, { backgroundColor: quiet ? c.textMuted : c.accentFill }]}>
      <Text size="2xs" weight="bold" style={{ color: quiet ? '#ffffff' : c.onAccent }}>
        {children}
      </Text>
    </View>
  )
}

const s = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8, paddingHorizontal: 4 },
  grow: { flex: 1, gap: 2 },
  counter: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center' }
})
