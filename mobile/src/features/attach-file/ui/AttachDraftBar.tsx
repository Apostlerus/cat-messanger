import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { plural, t } from '@/shared/lang'
import { formatSize } from '@/shared/lib'
import { Icon, IconButton, Text, useColors } from '~/shared/ui'
import { ticketOf, type AttachDraft } from '../model/useAttachDraft'

interface Props {
  drafts: AttachDraft[]
  // Сколько ещё готовится
  waiting: number
  onRemove: (draft: AttachDraft) => void
  onClear: () => void
  // Дорисовать на картинке
  onDraw: (draft: AttachDraft) => void
}

const nameOf = (draft: AttachDraft) => (draft.kind === 'picture' ? t('Картинка {width}×{height}', { width: draft.picture.width, height: draft.picture.height }) : draft.file.name)
const thumbOf = (draft: AttachDraft) => (draft.kind === 'picture' ? draft.picture.thumb : draft.file.thumb)
// На гифке не рисуют: от неё остался бы один кадр
const drawable = (draft: AttachDraft) => draft.kind === 'picture' && draft.picture.mime !== 'image/gif'
const isVideo = (draft: AttachDraft) => draft.kind === 'file' && draft.file.mime.startsWith('video/')

// Картинки и файлы, выбранные к отправке: полоска над полем ввода. Одно вложение названо, несколько стоят рядом
export function AttachDraftBar(props: Props) {
  const { drafts, waiting, onRemove, onDraw } = props
  return drafts.length + waiting > 1 ? <Several {...props} /> : <Single draft={drafts[0] ?? null} onRemove={onRemove} onDraw={onDraw} />
}

// Как вложение выглядит: сама картинка, кадр видео или, когда показать нечего, значок файла
function Thumb({ draft, style }: { draft: AttachDraft; style: StyleProp<ViewStyle> }) {
  const c = useColors()
  const thumb = thumbOf(draft)
  return (
    <View style={[s.thumb, { backgroundColor: thumb === null ? c.accentSoft : c.field }, style]}>
      {thumb === null ? <Icon name="File" color={c.accent} /> : <Image source={{ uri: 'data:image/jpeg;base64,' + thumb }} style={StyleSheet.absoluteFill} testID="attach-thumb" />}
      {thumb !== null && isVideo(draft) && (
        <View style={[s.play, { backgroundColor: c.scrim }]}>
          <Icon name="Play" color={c.onDark} size={16} />
        </View>
      )}
    </View>
  )
}

function Single({ draft, onRemove, onDraw }: { draft: AttachDraft | null } & Pick<Props, 'onRemove' | 'onDraw'>) {
  const c = useColors()
  return (
    <View style={[s.bar, { borderColor: c.border }]} testID="attach-draft">
      {draft === null ? <ActivityIndicator color={c.accent} style={s.small} /> : <Thumb draft={draft} style={s.small} />}
      <View style={s.fill}>
        <Text size="s" weight="medium" numberOfLines={1}>
          {draft === null ? t('Готовим к отправке…') : nameOf(draft)}
        </Text>
        {draft !== null && (
          <Text size="s" tone="muted" numberOfLines={2}>
            {t('{size}{reduced}. Текст уйдёт подписью', { size: formatSize(draft.kind === 'picture' ? draft.picture.size : draft.file.size), reduced: draft.kind === 'picture' && draft.picture.reduced ? t(', уменьшена') : '' })}
          </Text>
        )}
      </View>
      {draft !== null && drawable(draft) && <IconButton name="Brush" size={44} label={t('Дорисовать')} testID="attach-draw-on" onPress={() => onDraw(draft)} />}
      {draft !== null && <IconButton name="Close" label={t('Убрать вложение')} testID="attach-remove" onPress={() => onRemove(draft)} />}
    </View>
  )
}

function Several({ drafts, waiting, onRemove, onClear, onDraw }: Props) {
  const c = useColors()
  const count = drafts.length + waiting
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }} testID="attach-drafts">
      <View style={s.shelf}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.fill} contentContainerStyle={s.tiles}>
          {drafts.map((draft) => (
            <View key={ticketOf(draft)} accessible={false}>
              {drawable(draft) ? (
                <Pressable testID="attach-draw-on" accessibilityRole="button" accessibilityLabel={t('Дорисовать: {name}', { name: nameOf(draft) })} onPress={() => onDraw(draft)}>
                  <Thumb draft={draft} style={s.big} />
                  <View style={[s.dot, s.brush, { backgroundColor: c.scrim }]}>
                    <Icon name="Brush" color={c.onDark} size={14} />
                  </View>
                </Pressable>
              ) : (
                <Thumb draft={draft} style={s.big} />
              )}
              {thumbOf(draft) === null && (
                <Text size="2xs" tone="muted" numberOfLines={1} ellipsizeMode="middle" maxFontSizeMultiplier={1} style={s.name}>
                  {nameOf(draft)}
                </Text>
              )}
              <Pressable testID="attach-remove" accessibilityRole="button" accessibilityLabel={t('Убрать вложение: {nameOf}', { nameOf: nameOf(draft) })} hitSlop={6} style={s.cross} onPress={() => onRemove(draft)}>
                <View style={[s.dot, { backgroundColor: c.scrim }]}>
                  <Icon name="Close" color={c.onDark} size={16} />
                </View>
              </Pressable>
            </View>
          ))}
          {waiting > 0 && (
            <View style={[s.thumb, s.big, { backgroundColor: c.field }]}>
              <ActivityIndicator color={c.accent} />
            </View>
          )}
        </ScrollView>
        <IconButton name="Close" label={t('Убрать все вложения')} testID="attach-clear" onPress={onClear} />
      </View>
      <Text size="xs" tone="muted" style={s.words} testID="attach-words">
        {waiting > 0
          ? t('Готовим к отправке: {ready} из {count}…', { ready: drafts.length, count })
          : t('{count}: каждое уйдёт своим сообщением, текст — подписью к первому', { count: plural(count, '{n} вложение|{n} вложения|{n} вложений') })}
      </Text>
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  small: { width: 46, height: 46, borderRadius: 8 },
  big: { width: 68, height: 68, borderRadius: 10 },
  play: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  shelf: { flexDirection: 'row', alignItems: 'center' },
  tiles: { gap: 8, paddingLeft: 14, paddingTop: 8 },
  name: { position: 'absolute', left: 4, right: 4, bottom: 5, textAlign: 'center' },
  // Кружок маленький, а нажимается весь угол картинки
  cross: { position: 'absolute', top: 0, right: 0, padding: 4 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  brush: { position: 'absolute', left: 4, bottom: 4 },
  words: { paddingHorizontal: 14, paddingTop: 5, paddingBottom: 7 }
})
