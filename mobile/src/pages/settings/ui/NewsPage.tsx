import { FlatList, StyleSheet, View } from 'react-native'
import { RELEASE_NOTES } from '@/features/apply-update'
import { t } from '@/shared/lang'
import { NoteLines } from '~/features/apply-update'
import { type ScreenProps } from '~/shared/nav'
import { Header, Text, useBottomInset, useColors } from '~/shared/ui'

// Что нового было в прежних версиях, первыми последние
export function NewsPage({ navigation }: ScreenProps<'News'>) {
  const c = useColors()
  const bottom = useBottomInset()
  return (
    <View testID="news" style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('Прежние версии')} onBack={navigation.goBack} />
      <FlatList
        data={RELEASE_NOTES.slice(1)}
        keyExtractor={(note) => note.version}
        initialNumToRender={3}
        contentContainerStyle={[s.content, { paddingBottom: bottom + 24 }]}
        renderItem={({ item }) => (
          <View style={s.version}>
            <Text weight="bold" accessibilityRole="header">
              {item.version}
              {item.date !== '' && (
                <Text size="s" tone="muted">
                  {' · ' + item.date}
                </Text>
              )}
            </Text>
            <NoteLines note={item} />
          </View>
        )}
      />
    </View>
  )
}

const s = StyleSheet.create({
  content: { padding: 16, paddingTop: 4, width: '100%', maxWidth: 640, alignSelf: 'center' },
  version: { gap: 8, paddingVertical: 12 }
})
