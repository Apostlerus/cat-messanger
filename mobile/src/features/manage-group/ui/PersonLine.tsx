import { type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { type Person } from '@/entities/chat'
import { PersonAvatar } from '~/entities/chat'
import { Text, useColors } from '~/shared/ui'

interface Props {
  person: Person
  name: string
  hint: string
  // Справа: пометка
  trailing?: ReactNode
  onPress: () => void
  testID: string
}

// Строка о человеке: кружок, имя и пояснение. Нажатие открывает панель с подробностями и действиями
export function PersonLine({ person, name, hint, trailing, onPress, testID }: Props) {
  const c = useColors()
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={name} android_ripple={{ color: c.shadow }} onPress={onPress} style={s.line}>
      <PersonAvatar person={person} size={44} />
      <View style={s.fill}>
        <Text weight="medium" numberOfLines={1}>
          {name}
        </Text>
        <Text size="s" tone="muted" numberOfLines={1} testID="person-hint">
          {hint}
        </Text>
      </View>
      {trailing}
    </Pressable>
  )
}

// Под панелью человека: его кружок и имя крупно
export function PersonHead({ person, name, hint }: { person: Person; name: string; hint: string | null }) {
  return (
    <View style={s.head}>
      <PersonAvatar person={person} size={56} />
      <View style={s.fill}>
        <Text size="l" weight="bold" numberOfLines={2}>
          {name}
        </Text>
        {hint !== null && (
          <Text size="s" tone="muted">
            {hint}
          </Text>
        )}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 }
})
