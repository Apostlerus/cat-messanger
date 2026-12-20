import { useState, type RefObject } from 'react'
import { Image, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type TextInputInstance } from 'react-native'
import { type useSendMessage } from '@/features/send-message'
import { quoteText, STICKER_SETS, STICKERS, type Card, type StickerSet } from '@/entities/message'
import { formatSize } from '@/shared/lib'
import { AttachDraftBar, AttachSheet, type AttachDraft, type useAttachDraft } from '~/features/attach-file'
import { RecordingBar, type useVoiceRecorder } from '~/features/record-voice'
import { NewCardRows } from '~/features/saved-notes'
import { art } from '~/shared/art'
import { useBack } from '~/shared/nav'
import { font, Icon, IconButton, Text, useColors } from '~/shared/ui'

interface Props {
  message: ReturnType<typeof useSendMessage<AttachDraft>>
  attach: ReturnType<typeof useAttachDraft>
  voice: ReturnType<typeof useVoiceRecorder>
  input: RefObject<TextInputInstance | null>
  nameOf: (address: string) => string
  placeholder: string
  // Завести карточку: только в «Сохранённых»
  onCard?: (kind: Card['kind']) => void
}

// Строка ввода: текст, стикеры, вложение, голосовое и отправка. Над ней — к чему относится набранное (ответ или
// правка) и что приложено
export function Composer({ message, attach, voice, input, nameOf, placeholder, onCard }: Props) {
  const c = useColors()
  const [stickers, setStickers] = useState(false)
  const [attaching, setAttaching] = useState(false)
  useBack(stickers, () => setStickers(false))
  // «Назад» посреди записи её останавливает, но не выбрасывает: жестом по краю экрана легко задеть случайно
  const recording = voice.phase !== 'idle'
  useBack(recording, () => (voice.held ? voice.cancel() : voice.hold()))
  const { target, writing } = message
  const editing = target?.kind === 'edit'
  // Нечего отправлять — на месте «Отправить» микрофон
  const speak = message.empty && !editing && !attach.preparing && writing === null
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
      {!editing && (attach.preparing || attach.draft !== null) && <AttachDraftBar draft={attach.preparing ? null : attach.draft} onRemove={() => attach.setDraft(null)} />}
      {writing !== null && (
        <View style={[s.writing, { borderColor: c.border }]} testID="file-writing">
          <Text size="s" tone="muted">
            Готовим файл к отправке: {formatSize(writing.done)} из {formatSize(writing.total)}
          </Text>
          <View style={[s.track, { backgroundColor: c.accentSoft }]}>
            <View style={[s.done, { backgroundColor: c.accent, width: `${(writing.done / writing.total) * 100}%` }]} />
          </View>
        </View>
      )}
      {recording && <RecordingBar voice={voice} />}
      <View style={[s.line, recording && s.hidden]}>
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
        {!editing && (
          <IconButton
            name={onCard === undefined ? 'Attach' : 'Plus'}
            label={onCard === undefined ? 'Приложить картинку или файл' : 'Список дел, напоминание, пароль или файл'}
            testID="attach-button"
            disabled={message.busy || attach.preparing}
            onPress={() => {
              Keyboard.dismiss()
              setAttaching(true)
            }}
          />
        )}
        {speak ? (
          <IconButton name="Mic" label="Записать голосовое" testID="voice-record" color={c.accent} disabled={message.busy} onPress={() => void voice.start()} />
        ) : (
          <IconButton name={editing ? 'Check' : 'Send'} label={editing ? 'Сохранить' : 'Отправить'} testID="send" color={c.accent} disabled={message.empty || message.busy || attach.preparing} onPress={() => void message.send()} />
        )}
      </View>
      {attaching && (
        <AttachSheet onClose={() => setAttaching(false)} onPick={(kind) => void attach.pick(kind)}>
          {onCard !== undefined && (
            <NewCardRows
              onPick={(kind) => {
                setAttaching(false)
                onCard(kind)
              }}
            />
          )}
        </AttachSheet>
      )}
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
  hidden: { display: 'none' },
  writing: { paddingHorizontal: 14, paddingVertical: 8, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  done: { height: 4 },
  input: { flex: 1, maxHeight: 150, minHeight: 48, paddingVertical: 12, paddingHorizontal: 4 },
  sets: { flexDirection: 'row', paddingHorizontal: 8 },
  set: { paddingHorizontal: 14, height: 40, justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
  panel: { height: 268 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: 8 },
  sticker: { width: '100%', height: '100%' }
})
