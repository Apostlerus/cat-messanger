import { useEffect, useRef, useState, type RefObject } from 'react'
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type TextInputInstance } from 'react-native'
import { useMentions } from '@/features/mention-people'
import { type useSendMessage } from '@/features/send-message'
import { type GroupPerson } from '@/entities/chat'
import { quoteText, STICKER_SETS, type Card, type CollectionKind, type OwnPicture, type Sticker, type StickerSet } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { AttachDraftBar, AttachSheet, type AttachDraft, type useAttachDraft } from '~/features/attach-file'
import { MentionList } from '~/features/mention-people'
import { RecordingBar, type useVoiceRecorder } from '~/features/record-voice'
import { NewCardRows } from '~/features/saved-notes'
import { useBack } from '~/shared/nav'
import { font, Icon, IconButton, Text, useColors } from '~/shared/ui'
import { CollectionGrid } from './CollectionGrid'
import { LinkPreviewBar } from './LinkPreviewBar'
import { StickerGrid } from './StickerGrid'

interface Props {
  message: ReturnType<typeof useSendMessage<AttachDraft>>
  attach: ReturnType<typeof useAttachDraft>
  voice: ReturnType<typeof useVoiceRecorder>
  input: RefObject<TextInputInstance | null>
  nameOf: (address: string) => string
  // Участники группы: их зовут через «@». null — звать некого
  people: GroupPerson[] | null
  placeholder: string
  // Завести карточку: только в «Сохранённых»
  onCard?: (kind: Card['kind']) => void
  // Отказ текстом для человека; null снимает прежний
  onError: (text: string | null) => void
}

// Строка ввода: текст, стикеры, вложение, голосовое и отправка. Над ней — к чему относится набранное (ответ или
// правка) и что приложено
export function Composer({ message, attach, voice, input, nameOf, people, placeholder, onCard, onError }: Props) {
  const c = useColors()
  const [stickers, setStickers] = useState(false)
  const [attaching, setAttaching] = useState(false)
  useBack(stickers, () => setStickers(false))
  // «Назад» посреди записи её останавливает, но не выбрасывает: жестом по краю экрана легко задеть случайно
  const recording = voice.phase !== 'idle'
  useBack(recording, () => (voice.held ? voice.cancel() : voice.hold()))
  const { target, writing } = message
  // Поле говорит о курсоре раньше, чем о тексте, или позже: место и текст запоминаются порознь
  const [caret, setCaret] = useState<number | null>(null)
  const mention = useMentions(people, message.text, (start, end, piece) => {
    message.setText(message.text.slice(0, start) + piece + message.text.slice(end))
    // Курсор — за вставленным. Новый текст поле получит со следующей отрисовкой
    setTimeout(() => input.current?.setSelection(start + piece.length, start + piece.length), 0)
  })
  const { onCaret } = mention
  const tracked = useRef(onCaret)
  tracked.current = onCaret
  useEffect(() => tracked.current(message.text, caret), [message.text, caret])
  const editing = target?.kind === 'edit'
  // Нечего отправлять — на месте «Отправить» микрофон
  const speak = message.empty && !editing && attach.waiting === 0 && writing === null
  return (
    <View>
      {target !== null && (
        <View style={[s.target, { borderColor: c.border }]}>
          <Icon name={target.kind === 'edit' ? 'Pencil' : 'Reply'} color={c.accent} />
          <View style={s.fill}>
            <Text size="s" weight="medium" tone="accent" numberOfLines={1}>
              {target.kind === 'edit' ? t('Правка сообщения') : t('Ответ: {name}', { name: target.entry.mine ? t('Вы') : target.entry.author === null ? t('собеседнику') : nameOf(target.entry.author) })}
            </Text>
            <Text size="s" tone="muted" numberOfLines={1}>
              {quoteText(target.entry.text, target.entry.image !== null)}
            </Text>
          </View>
          <IconButton name="Close" label={t('Отменить')} testID="target-cancel" onPress={message.cancel} />
        </View>
      )}
      {!editing && (attach.waiting > 0 || attach.drafts.length > 0) && <AttachDraftBar drafts={attach.drafts} waiting={attach.waiting} onRemove={attach.remove} onClear={attach.clear} />}
      {!recording && !stickers && <MentionList options={mention.options} onPick={mention.pick} />}
      {message.preview !== null && <LinkPreviewBar preview={message.preview} onRefuse={message.refusePreview} />}
      {writing !== null && (
        <View style={[s.writing, { borderColor: c.border }]} testID="file-writing">
          <Text size="s" tone="muted">
            {t('Готовим файл к отправке: {done} из {total}', { done: formatSize(writing.done), total: formatSize(writing.total) })}
            {writing.queue > 0 && t('. Ждут очереди: {queue}', { queue: writing.queue })}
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
          label={t('Стикеры и гифки')}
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
          onBlur={() => setCaret(null)}
          onSelectionChange={({ nativeEvent: { selection } }) => setCaret(selection.start === selection.end ? selection.end : null)}
          style={[s.input, { color: c.text, fontSize: font('m') }]}
        />
        {!editing && (
          <IconButton
            name={onCard === undefined ? 'Attach' : 'Plus'}
            label={onCard === undefined ? t('Приложить картинку или файл') : t('Список дел, напоминание, пароль или файл')}
            testID="attach-button"
            disabled={message.busy || attach.waiting > 0}
            onPress={() => {
              Keyboard.dismiss()
              setAttaching(true)
            }}
          />
        )}
        {speak ? (
          <IconButton name="Mic" label={t('Записать голосовое')} testID="voice-record" color={c.accent} disabled={message.busy} onPress={() => void voice.start()} />
        ) : (
          <IconButton name={editing ? 'Check' : 'Send'} label={editing ? t('Сохранить') : t('Отправить')} testID="send" color={c.accent} disabled={message.empty || message.busy || (attach.waiting > 0 && !editing)} onPress={() => void message.send()} />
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
      {stickers && <Stickers onPick={(sticker) => void message.sendSticker(sticker)} onOwn={(kind, one) => void message.sendOwn(kind, one)} onError={onError} />}
    </View>
  )
}

// Панель под полем ввода: наборы стикеров, как на компьютере, свои стикеры и свои гифки. Смайлики есть на клавиатуре телефона.
// Открывается там, где её оставили, пока открыт Kot
type Shelf = StickerSet | CollectionKind
let lastShelf: Shelf = 'manul'

function Stickers({ onPick, onOwn, onError }: { onPick: (sticker: Sticker) => void; onOwn: (kind: CollectionKind, one: OwnPicture) => void; onError: (text: string | null) => void }) {
  const c = useColors()
  const { width, height } = useWindowDimensions()
  // Телефон на боку низкий: над панелью должны остаться поле ввода и хоть немного ленты
  const tall = { height: Math.min(268, Math.round(height * 0.42)) }
  const [set, setShelf] = useState<Shelf>(lastShelf)
  const setSet = (next: Shelf) => {
    lastShelf = next
    setShelf(next)
  }
  const shelves: { id: Shelf; title: string }[] = [...STICKER_SETS, { id: 'stickers', title: t('Мои', { context: 'стикеры' }) }, { id: 'gifs', title: t('Гифки') }]
  return (
    <View testID="stickers" style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
      <View style={s.sets}>
        {shelves.map((one) => (
          <Pressable key={one.id} testID={'shelf-' + one.id} accessibilityRole="tab" accessibilityState={{ selected: one.id === set }} onPress={() => setSet(one.id)} style={[s.set, one.id === set && { borderColor: c.accent }]}>
            <Text size="s" weight="medium" tone={one.id === set ? 'accent' : 'muted'}>
              {one.title}
            </Text>
          </Pressable>
        ))}
      </View>
      {set === 'gifs' || set === 'stickers' ? (
        <View style={[tall, s.grid]}>
          <CollectionGrid key={set} kind={set} width={width - 16} onPick={(one) => onOwn(set, one)} onError={onError} />
        </View>
      ) : (
        <ScrollView style={tall} contentContainerStyle={s.grid}>
          <StickerGrid set={set} width={width - 16} onPick={onPick} />
        </ScrollView>
      )}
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
  // Крупный шрифт: не поместились — стоят в две строки
  sets: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 },
  set: { paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
  grid: { paddingHorizontal: 8, paddingBottom: 8 }
})
