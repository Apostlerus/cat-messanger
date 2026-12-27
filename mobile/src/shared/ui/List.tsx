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
export function SwitchRow({ label, note, value, disabled = false, onChange, testID }: { label: string; note?: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void; testID?: string }) {
  const c = useColors()
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} accessibilityLabel={label} disabled={disabled} android_ripple={{ color: c.shadow }} onPress={() => onChange(!value)} style={s.row}>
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

interface CheckProps {
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
  onLongPress?: () => void
  // Что прочесть вслух
  label: string
  children: ReactNode
  testID?: string
}

// Дело в списке: квадратик, в котором ставят галочку. Нажимается вся строка, сделанное зачёркнуто
export function CheckLine({ checked, disabled = false, onChange, onLongPress, label, children, testID }: CheckProps) {
  const c = useColors()
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label} disabled={disabled} onPress={() => onChange(!checked)} onLongPress={onLongPress} style={s.check}>
      <View style={[s.box, { borderColor: checked ? c.accentFill : c.textMuted }, checked && { backgroundColor: c.accentFill }]}>{checked && <Icon name="Check" color={c.onAccent} size={18} />}</View>
      <Text tone={checked ? 'muted' : 'normal'} style={[s.words, checked && s.struck]}>
        {children}
      </Text>
    </Pressable>
  )
}

interface CheckRowProps {
  // Слева: кружок человека
  leading?: ReactNode
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
  testID?: string
}

// Выбор из списка: кружок, если это человек, имя, пояснение и отметка справа. Нажимается вся строка
export function CheckRow({ leading, label, hint, checked, disabled = false, onChange, testID }: CheckRowProps) {
  const c = useColors()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      android_ripple={{ color: c.shadow }}
      onPress={() => onChange(!checked)}
      style={[s.row, { opacity: disabled ? 0.45 : 1 }]}
    >
      {leading}
      <View style={s.grow}>
        <Text numberOfLines={1}>{label}</Text>
        {hint !== undefined && (
          <Text size="s" tone="muted">
            {hint}
          </Text>
        )}
      </View>
      <View style={[s.box, { borderColor: checked ? c.accentFill : c.textMuted }, checked && { backgroundColor: c.accentFill }]}>{checked && <Icon name="Check" color={c.onAccent} size={18} />}</View>
    </Pressable>
  )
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
  check: { flexDirection: 'row', gap: 10, minHeight: 40, alignItems: 'center', paddingVertical: 6 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1 },
  struck: { textDecorationLine: 'line-through' },
  counter: { minWidth: 24, minHeight: 24, borderRadius: 999, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center' }
})
