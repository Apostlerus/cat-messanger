import { StyleSheet, View } from 'react-native'
import { type useChatSearch } from '@/features/search-in-chat'
import { t } from '@/shared/lang'
import { useBack } from '~/shared/nav'
import { Header, IconButton, Input, Text, useColors } from '~/shared/ui'

type Search = ReturnType<typeof useChatSearch>

// Шапка чата, пока в нём ищут: поле вместо имени. «Назад» закрывает поиск, а не чат
export function ChatSearchField({ search }: { search: Search }) {
  const c = useColors()
  useBack(true, search.close)
  return (
    <Header
      left={<IconButton name="Back" label={t('Закрыть поиск')} testID="chat-find-close" color={c.text} onPress={search.close} />}
      middle={
        <Input
          autoFocus
          testID="chat-find-input"
          style={s.fill}
          placeholder={t('Поиск в этом чате')}
          value={search.query}
          returnKeyType="search"
          submitBehavior="submit"
          onChangeText={search.setQuery}
          // «Найти» на клавиатуре — к более раннему, как Enter на компьютере
          onSubmitEditing={search.older}
        />
      }
    >
      <View style={s.edge} />
    </Header>
  )
}

// На месте поля ввода: которое из найденного на экране и переход к соседнему. Стоит над клавиатурой, под большим пальцем
export function ChatSearchSteps({ search }: { search: Search }) {
  return (
    <View testID="chat-find" style={s.steps}>
      <Text size="s" tone="muted" testID="chat-find-count" accessibilityLiveRegion="polite" style={s.fill}>
        {search.count}
      </Text>
      <IconButton name="ChevronUp" label={t('Раньше')} testID="chat-find-older" disabled={!search.canOlder} onPress={search.older} />
      <IconButton name="ChevronDown" label={t('Позже')} testID="chat-find-newer" disabled={!search.canNewer} onPress={search.newer} />
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  edge: { width: 8 },
  steps: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, minHeight: 56 }
})
