import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { type MentionOption } from '@/features/mention-people'
import { t } from '@/shared/lang'
import { PersonAvatar } from '~/entities/chat'
import { Text, useColors } from '~/shared/ui'

// Кого позвать: список над полем ввода, пока набирают «@…». Клавиатуру нажатие не прячет
export function MentionList({ options, onPick }: { options: MentionOption[]; onPick: (option: MentionOption) => void }) {
  const c = useColors()
  if (options.length === 0) return null
  return (
    <ScrollView testID="mention-list" keyboardShouldPersistTaps="always" style={[s.list, { borderColor: c.border }]}>
      {options.map((option) => (
        <Pressable key={option.tag} testID={'mention-' + option.tag.slice(1)} accessibilityRole="button" accessibilityLabel={t('Позвать: {title}', { title: option.title })} android_ripple={{ color: c.shadow }} onPress={() => onPick(option)} style={s.option}>
          {option.person === null ? (
            <View style={[s.sign, { backgroundColor: c.accentSoft }]}>
              <Text weight="bold" tone="accent">
                @
              </Text>
            </View>
          ) : (
            <PersonAvatar person={option.person} size={34} />
          )}
          <View style={s.words}>
            <Text weight="medium" numberOfLines={1}>
              {option.title}
            </Text>
            {option.hint !== '' && (
              <Text size="s" tone="muted" numberOfLines={1}>
                {option.hint}
              </Text>
            )}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  // Видно не больше четырёх с половиной строк: дальше прокрутка, и лента над списком не пропадает
  list: { flexGrow: 0, maxHeight: 234, borderBottomWidth: StyleSheet.hairlineWidth },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 4 },
  sign: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1 }
})
