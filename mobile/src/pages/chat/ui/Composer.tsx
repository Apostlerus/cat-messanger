import { useEffect, useRef, useState, type RefObject } from 'react'
import { Keyboard, StyleSheet, View } from 'react-native'
import { useMentions } from '@/features/mention-people'
import { type useSendMessage } from '@/features/send-message'
import { type GroupPerson } from '@/entities/chat'
import { quoteText, type Card } from '@/entities/message'
import { t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { AttachDraftBar, AttachSheet, type AttachDraft, type useAttachDraft } from '~/features/attach-file'
import { MentionList } from '~/features/mention-people'
import { RecordingBar, type useVoiceRecorder } from '~/features/record-voice'
import { NewCardRows } from '~/features/saved-notes'
import { EmojiField, EmojiText, type EmojiFieldHandle } from '~/shared/emoji'
import { forgetAttachment } from '~/shared/native'
import { useBack } from '~/shared/nav'
import { font, Icon, IconButton, Text, useColors } from '~/shared/ui'
import { type usePickPanel } from '../model/usePickPanel'
import { LinkPreviewBar } from './LinkPreviewBar'
import { PickPanel } from './PickPanel'

interface Props {
  message: ReturnType<typeof useSendMessage<AttachDraft>>
  attach: ReturnType<typeof useAttachDraft>
  voice: ReturnType<typeof useVoiceRecorder>
  input: RefObject<EmojiFieldHandle | null>
  // Панель смайликов. Место внизу экрана она делит с клавиатурой, поэтому знает о ней и сам экран
  panel: ReturnType<typeof usePickPanel>
  nameOf: (address: string) => string
  // Участники группы: их зовут через «@». null — звать некого
  people: GroupPerson[] | null
  placeholder: string
  // Рисовать: на картинке, выбранной к отправке, или, если null, на чистом листе
  onDraw: (draft: AttachDraft | null) => void
  // Завести карточку: только в «Сохранённых»
  onCard?: (kind: Card['kind']) => void
  // Отказ текстом для человека; null снимает прежний
  onError: (text: string | null) => void
}

// Строка ввода: текст, смайлики со стикерами, вложение, голосовое и отправка. Над ней — к чему относится набранное (ответ
// или правка) и что приложено
export function Composer({ message, attach, voice, input, panel, nameOf, people, placeholder, onDraw, onCard, onError }: Props) {
  const c = useColors()
  const [attaching, setAttaching] = useState(false)
  useBack(panel.open, panel.close)
  // «Назад» посреди записи её останавливает, но не выбрасывает: жестом по краю экрана легко задеть случайно
  const recording = voice.phase !== 'idle'
  useBack(recording, () => (voice.held ? voice.cancel() : voice.hold()))
  const { target, writing } = message
  // Поле говорит о курсоре раньше, чем о тексте, или позже: место и текст запоминаются порознь
  const [caret, setCaret] = useState<number | null>(null)
  const mention = useMentions(people, message.text, (start, end, piece) => input.current?.replace(start, end, piece))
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
              <EmojiText text={quoteText(target.entry.text, target.entry.image !== null)} />
            </Text>
          </View>
          <IconButton name="Close" label={t('Отменить')} testID="target-cancel" onPress={message.cancel} />
        </View>
      )}
      {!editing && (attach.waiting > 0 || attach.drafts.length > 0) && <AttachDraftBar drafts={attach.drafts} waiting={attach.waiting} onRemove={attach.remove} onClear={attach.clear} onDraw={onDraw} />}
      {!recording && !panel.open && <MentionList options={mention.options} onPick={mention.pick} />}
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
          name={panel.open ? 'Keyboard' : 'Smile'}
          label={panel.open ? t('Клавиатура') : t('Смайлики, стикеры и гифки')}
          testID="stickers-button"
          onPress={panel.toggle}
        />
        <EmojiField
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
          // К исправленному сообщению картинку не приложить
          onPictures={({ tickets, left }) => (editing ? tickets.forEach(forgetAttachment) : void attach.take(tickets, left))}
          onFail={onError}
          // Коснулись поля: в нём снова набирают
          onFocus={panel.leave}
          onPress={panel.leave}
          onBlur={() => setCaret(null)}
          onSelectionChange={({ nativeEvent: { selection } }) => setCaret(selection.start === selection.end ? selection.end : null)}
          style={[s.input, { color: c.text, fontSize: font('m') }]}
        />
        {!editing && (
          <IconButton
            name={onCard === undefined ? 'Attach' : 'Plus'}
            label={onCard === undefined ? t('Приложить картинки или файлы') : t('Список дел, напоминание, пароль или файл')}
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
          <IconButton name={editing ? 'Check' : 'Send'} label={editing ? t('Сохранить') : t('Отправить')} testID="send" color={c.accent} disabled={message.empty || message.busy || (attach.preparing && !editing)} onPress={() => void message.send()} />
        )}
      </View>
      {attaching && (
        <AttachSheet onClose={() => setAttaching(false)} onPick={(kind) => void attach.pick(kind)} onDraw={() => onDraw(null)}>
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
      {panel.shown && (
        <PickPanel
          height={panel.height}
          onEmoji={(text, spaced) => input.current?.insert(text, spaced)}
          onErase={() => input.current?.erase()}
          onSticker={(sticker) => void message.sendSticker(sticker)}
          onOwn={(kind, one) => void message.sendOwn(kind, one)}
          onError={onError}
        />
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
  input: { maxHeight: 150, minHeight: 48, paddingVertical: 12, paddingHorizontal: 4 }
})
