import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { filterChats } from '@/features/search-chats'
import { canWriteIn, isSaved, SAVED_HINT, SAVED_TITLE, twinFinder, type ChatInfo } from '@/entities/chat'
import { openSaved } from '@/entities/message'
import { plural, t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { ChatRow } from '~/entities/chat'
import { useKot } from '~/entities/messenger'
import { forgetAttachment, type Given } from '~/shared/native'
import { type ScreenProps } from '~/shared/nav'
import { Avatar, ErrorText, Header, Icon, Input, Text, useColors } from '~/shared/ui'

// В другой программе нажали «Поделиться» и выбрали Kot: в какой чат это положить. Само ничего не уходит: файлы встанут
// к полю ввода, текст — в него, и «Отправить» нажмёт человек
export function GivePage({ navigation, route }: ScreenProps<'Give'>) {
  const { given } = route.params
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { profile, chats } = useKot()
  const [query, setQuery] = useState('')
  const { busy, error, run } = useAction()

  // Передумали или поделились ещё раз, не ответив: прежние файлы больше не нужны
  const passed = useRef(false)
  useEffect(() => {
    passed.current = false
    return () => {
      if (!passed.current) given.tickets.forEach(forgetAttachment)
    }
  }, [given])

  const to = (id: string) => {
    passed.current = true
    // Чат уже открыт под этим экраном — возвращаемся в него: набранное там на месте
    navigation.popTo('Chat', { id, given })
  }
  const revoked = profile !== null && profile.revoked !== null
  const open = chats.filter((chat) => canWriteIn(chat, revoked))
  const saved = open.find(isSaved)
  // «Сохранённые» — первыми: отложить себе хотят чаще всего, а сами они в списке могут стоять далеко
  const shown = filterChats(saved === undefined ? open : [saved, ...open.filter((chat) => chat !== saved)], query)
  const twin = twinFinder(chats)

  return (
    <View testID="give" style={[s.fill, { backgroundColor: c.bg }]}>
      <Header title={t('Кому отправить')} onBack={navigation.goBack} />
      <Gift given={given} />
      <View style={s.search}>
        <Input testID="give-search" placeholder={t('Поиск')} value={query} onChangeText={setQuery} />
      </View>
      {error !== null && <ErrorText style={s.error}>{error}</ErrorText>}
      <FlatList
        data={shown}
        keyExtractor={(chat) => chat.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        renderItem={({ item }) => <ChatRow chat={item} twin={twin(item)} quiet onPress={(chat: ChatInfo) => to(chat.id)} onLongPress={(chat: ChatInfo) => to(chat.id)} />}
        ListHeaderComponent={
          saved === undefined && query.trim() === '' && !revoked ? (
            <Pressable testID="give-saved" accessibilityRole="button" disabled={busy} android_ripple={{ color: c.shadow }} style={s.saved} onPress={() => run(async () => to((await openSaved()).id))}>
              <Avatar seed={null} name={SAVED_TITLE} size={54} icon="Bookmark" />
              <View style={s.fill}>
                <Text weight="medium">{SAVED_TITLE}</Text>
                <Text size="s" tone="muted">
                  {SAVED_HINT}
                </Text>
              </View>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          revoked || query.trim() !== '' ? (
            <Text tone="muted" style={s.empty}>
              {revoked ? t('Это устройство отозвано: писать с него нельзя, а новые сообщения сюда не приходят.') : t('Ничего не найдено')}
            </Text>
          ) : undefined
        }
      />
    </View>
  )
}

// Что отдали: сколько файлов и начало текста
function Gift({ given }: { given: Given }) {
  const c = useColors()
  const { length } = given.tickets
  return (
    <View testID="give-what" style={[s.gift, { backgroundColor: c.accentSoft }]}>
      <Icon name={length > 0 ? 'Attach' : 'Share'} color={c.accent} />
      <View style={s.fill}>
        {length > 0 && <Text size="s" weight="medium">{plural(length, '{n} файл|{n} файла|{n} файлов')}</Text>}
        {given.text !== '' && (
          <Text size="s" tone={length > 0 ? 'muted' : 'normal'} numberOfLines={2}>
            {given.text}
          </Text>
        )}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  gift: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  search: { paddingHorizontal: 12, paddingVertical: 8 },
  error: { paddingHorizontal: 14, paddingBottom: 8 },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  empty: { padding: 32, textAlign: 'center' }
})
