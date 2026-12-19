import { type ReactNode, type Ref } from 'react'
import { StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native'
import { Text } from './Text'
import { font, useColors } from './theme/theme'
import { radius } from './theme/tokens'

interface InputProps extends TextInputProps {
  ref?: Ref<TextInputInstance>
}

// Поле ввода. Строки Kot (адрес, приглашение) набирают моноширинным и без подсказок клавиатуры: code
export function Input({ style, code = false, ...rest }: InputProps & { code?: boolean }) {
  const c = useColors()
  return (
    <TextInput
      placeholderTextColor={c.textMuted}
      selectionColor={c.accent}
      cursorColor={c.accent}
      {...(code ? { autoCapitalize: 'none', autoCorrect: false, spellCheck: false } : {})}
      {...rest}
      style={[s.input, { backgroundColor: c.field, color: c.text, fontSize: font('m') }, code && s.code, rest.multiline && s.many, style]}
    />
  )
}

// Поле с подписью над ним и пояснением под ним
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <Text size="s" tone="muted">
        {label}
      </Text>
      {children}
      {hint !== undefined && (
        <Text size="s" tone="muted">
          {hint}
        </Text>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  input: { minHeight: 46, borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 10 },
  many: { minHeight: 92, textAlignVertical: 'top' },
  code: { fontFamily: 'monospace' },
  field: { gap: 6, marginTop: 14 }
})
