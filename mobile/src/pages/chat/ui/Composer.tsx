import { useState, type RefObject } from 'react'
import { Image, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type TextInputInstance } from 'react-native'
import { type useSendMessage } from '@/features/send-message'
import { quoteText, STICKER_SETS, STICKERS, type StickerSet } from '@/entities/message'
import { art } from '~/shared/art'
import { useBack } from '~/shared/nav'
import { font, Icon, IconButton, Text, useColors } from '~/shared/ui'

interface Props {
  message: ReturnType<typeof useSendMessage>
  input: RefObject<TextInputInstance | null>
  nameOf: (address: string) => string
  placeholder: string
}

// Строка ввода: текст, стикеры и отправка. Над ней — к чему относится набранное: ответ или правка
export function Composer({ message, input, nameOf, placeholder }: Props) {
  const c = useColors()
  const [stickers, setStickers] = useState(false)
  useBack(stickers, () => setStickers(false))
  const { target } = message
  return (
    <View>
      {target !== null && (
        <View style={[s.target, { borderColor: c.border }]}>
          <Icon name={target.kind === 'edit' ? 'Pencil' : 'Reply'} color={c.accent} />
          <View style={s.fill}>
            <Text size="s" weight="medium" tone="accent" numberOfLines={1}>
              {target.kind === 'edit' ? 'Правка сообщения' : 'Ответ: ' + (target.entry.mine ? 'Вы' : target.entry.author === null ? 'собеседнику' : nameOf(target.entry.author))}
            </Text>
            <Text size="s" tone="muted" numberOfLines={1}>
              {quoteText(target.entry.text, target.entry.image !== null)}
            </Text>
          </View>
          <IconButton name="Close" label="Отменить" testID="target-cancel" onPress={message.cancel} />
        </View>
      )}
      <View style={s.line}>
        <IconButton
          name="Smile"
          label="Стикеры"
          testID="stickers-button"
          color={stickers ? c.accent : undefined}
          onPress={() => {
            Keyboard.dismiss()
            setStickers(!stickers)
          }}
        />
        <TextInput
          ref={input}
          testID="message-input"
          multiline
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={c.textMuted}
          selectionColor={c.accent}
          cursorColor={c.accent}
          value={message.text}
          onChangeText={message.setText}
          onFocus={() => setStickers(false)}
          style={[s.input, { color: c.text, fontSize: font('m') }]}
        />
        <IconButton name={target?.kind === 'edit' ? 'Check' : 'Send'} label={target?.kind === 'edit' ? 'Сохранить' : 'Отправить'} testID="send" color={c.accent} disabled={message.empty || message.busy} onPress={() => void message.send()} />
      </View>
      {stickers && (
        <Stickers
          onPick={(id) => {
            const sticker = STICKERS.find((one) => one.id === id)
            if (sticker !== undefined) void message.sendSticker(sticker)
          }}
        />
      )}
    </View>
  )
}

// Панель стикеров: два набора, как на компьютере
function Stickers({ onPick }: { onPick: (id: string) => void }) {
  const c = useColors()
  const { width } = useWindowDimensions()
  const [set, setSet] = useState<StickerSet>('manul')
  const columns = Math.max(4, Math.floor(width / 96))
  const side = Math.floor((width - 16) / columns)
  return (
    <View testID="stickers" style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
      <View style={s.sets}>
        {STICKER_SETS.map((one) => (
          <Pressable key={one.id} accessibilityRole="tab" accessibilityState={{ selected: one.id === set }} onPress={() => setSet(one.id)} style={[s.set, one.id === set && { borderColor: c.accent }]}>
            <Text size="s" weight="medium" tone={one.id === set ? 'accent' : 'muted'}>
              {one.title}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView style={s.panel} contentContainerStyle={s.grid}>
        {STICKERS.filter((one) => one.set === set).map((one) => (
          <Pressable key={one.id} testID={'sticker-' + one.id} accessibilityRole="button" accessibilityLabel={one.title} android_ripple={{ color: c.shadow }} onPress={() => onPick(one.id)} style={{ width: side, height: side, padding: 6 }}>
            <Image source={art(one.url)} style={s.sticker} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  target: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 4, paddingVertical: 3 },
  input: { flex: 1, maxHeight: 150, minHeight: 48, paddingVertical: 12, paddingHorizontal: 4 },
  sets: { flexDirection: 'row', paddingHorizontal: 8 },
  set: { paddingHorizontal: 14, height: 40, justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
  panel: { height: 268 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 8 },
  sticker: { width: '100%', height: '100%' }
})
