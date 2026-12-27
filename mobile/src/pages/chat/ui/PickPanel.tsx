import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { EMOJI, ICQ_GROUP, place, type PanelSection } from '@/features/pick-emoji'
import { STICKER_SETS, STICKERS, type CollectionKind, type OwnPicture, type Sticker } from '@/entities/message'
import { ICQ_SMILEYS } from '@/shared/emoji'
import { t } from '@/shared/lang'
import { art } from '~/shared/art'
import { EmojiText } from '~/shared/emoji'
import { IconButton, Text, useColors, useFreeWidth } from '~/shared/ui'
import { CollectionGrid } from './CollectionGrid'
import { StickerGrid } from './StickerGrid'

const SECTIONS: { id: PanelSection; title: string }[] = [
  { id: 'emoji', title: t('Эмодзи') },
  { id: 'stickers', title: t('Стикеры') },
  { id: 'gifs', title: t('Гифки') }
]

// Плитка вкладки «Эмодзи». spaced — код «:)» отделяется пробелами, иначе он не узнается
interface Face {
  text: string
  label: string
  spaced: boolean
}

interface FaceGroup {
  id: string
  title: string
  // Строка над плитками
  note: string
  icon: string
  faces: Face[]
}

const GROUPS: FaceGroup[] = [
  ...EMOJI.map(({ id, title, icon, items }) => ({ id, title, note: title, icon, faces: items.map((text) => ({ text, label: text, spaced: false })) })),
  {
    id: ICQ_GROUP,
    title: t('Как в аське'),
    note: t('Как в аське: «:)» можно набрать и руками — в поле он сразу станет смайликом'),
    icon: ICQ_SMILEYS[0].code,
    faces: ICQ_SMILEYS.map(({ code, title }) => ({ text: code, label: title + '  ' + code, spaced: true }))
  }
]

// Плитка смайлика: ширина не меньше, высота ровно
const TILE = 46
// Шрифт на плитке: картинка Fluent в нём 32 точки, а у колобка на точку рисунка приходится одна точка вёрстки
const FACE = 24.6
const PIXEL_FACE = 16

// Стереть перед курсором. Кнопку держат — стирает дальше
function EraseButton({ onErase }: { onErase: () => void }) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const act = useRef(onErase)
  act.current = onErase
  const stop = () => {
    if (timer.current !== null) clearInterval(timer.current)
    timer.current = null
  }
  useEffect(() => stop, [])
  const hold = () => {
    stop()
    timer.current = setInterval(() => act.current(), 80)
  }
  return <IconButton name="Backspace" label={t('Стереть')} size={44} testID="emoji-erase" onPress={onErase} onLongPress={hold} onPressOut={stop} />
}

const FaceTile = memo(function FaceTile({ face, side, onPick }: { face: Face; side: number; onPick: (face: Face) => void }) {
  const c = useColors()
  return (
    <Pressable testID="emoji-item" accessibilityRole="button" accessibilityLabel={face.label} android_ripple={{ color: c.shadow, borderless: true, radius: TILE / 2 }} onPress={() => onPick(face)} style={[s.tile, { width: side }]}>
      <Text allowFontScaling={false} style={{ fontSize: face.spaced ? PIXEL_FACE : FACE }}>
        <EmojiText text={face.text} />
      </Text>
    </Pressable>
  )
})

// Что на панели выбрано: раздел и вкладка в нём
type Shelf = typeof place

interface Actions {
  // Поставить в поле туда, где курсор
  onEmoji: (text: string, spaced: boolean) => void
  onSticker: (sticker: Sticker) => void
  onOwn: (kind: CollectionKind, one: OwnPicture) => void
  onError: (text: string | null) => void
}

interface Props extends Actions {
  height: number
  onErase: () => void
}

// Панель под полем ввода, та же, что на компьютере: эмодзи и «аськины» смайлики, стикеры и свои гифки. Смайлик встаёт в
// поле, и панель остаётся открытой: подряд часто ставят несколько. Стикер и гифка уходят сразу. Открывается панель там,
// где её оставили, пока открыт Kot
export function PickPanel({ height, onErase, ...actions }: Props) {
  const c = useColors()
  const [shelf, setShelf] = useState<Shelf>(() => ({ ...place }))
  // Плиток много, и строятся они заметное время. Сама панель и нажатая вкладка показываются сразу, а плитки — следом
  const built = useDeferredValue(shelf, null)
  const show = (next: Partial<Shelf>) => {
    Object.assign(place, next)
    setShelf({ ...shelf, ...next })
  }
  // Каждый поставленный смайлик меняет текст, и панель рисуется заново. Плиткам это ни к чему
  const latest = useRef(actions)
  latest.current = actions
  const steady = useMemo<Actions>(
    () => ({
      onEmoji: (text, spaced) => latest.current.onEmoji(text, spaced),
      onSticker: (sticker) => latest.current.onSticker(sticker),
      onOwn: (kind, one) => latest.current.onOwn(kind, one),
      onError: (text) => latest.current.onError(text)
    }),
    []
  )
  const { section, group, set } = shelf
  return (
    <View testID="stickers" style={{ height, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
      <View style={s.sections}>
        {SECTIONS.map((one) => (
          <Pressable key={one.id} testID={'panel-' + one.id} accessibilityRole="tab" accessibilityState={{ selected: one.id === section }} onPress={() => show({ section: one.id })} style={[s.section, one.id === section && { borderColor: c.accent }]}>
            <Text size="s" weight="medium" tone={one.id === section ? 'accent' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.5}>
              {one.title}
            </Text>
          </Pressable>
        ))}
        {section === 'emoji' && <EraseButton onErase={onErase} />}
      </View>
      {section === 'emoji' && (
        <View style={[s.tabs, { borderColor: c.border }]}>
          {GROUPS.map((one) => (
            <Pressable key={one.id} testID={'emoji-tab-' + one.id} accessibilityRole="tab" accessibilityLabel={one.title} accessibilityState={{ selected: one.id === group }} onPress={() => show({ group: one.id })} style={[s.tab, one.id === group && { backgroundColor: c.accentSoft }]}>
              <Text allowFontScaling={false} style={{ fontSize: one.id === ICQ_GROUP ? PIXEL_FACE : 19 }}>
                <EmojiText text={one.icon} />
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {section === 'stickers' && (
        <View style={[s.tabs, { borderColor: c.border }]}>
          {STICKER_SETS.map((one) => {
            const first = STICKERS.find((sticker) => sticker.set === one.id)
            return (
              <Pressable key={one.id} testID={'shelf-' + one.id} accessibilityRole="tab" accessibilityLabel={t('Стикеры: {title}', { title: one.title })} accessibilityState={{ selected: set === one.id }} onPress={() => show({ set: one.id })} style={[s.tab, s.setTab, set === one.id && { backgroundColor: c.accentSoft }]}>
                {first !== undefined && <Image source={art(first.url)} style={s.setPicture} />}
              </Pressable>
            )
          })}
          <Pressable testID="shelf-own" accessibilityRole="tab" accessibilityLabel={t('Стикеры, которые добавили вы')} accessibilityState={{ selected: set === 'own' }} onPress={() => show({ set: 'own' })} style={[s.tab, s.ownTab, set === 'own' && { backgroundColor: c.accentSoft }]}>
            <Text size="s" weight="medium" tone={set === 'own' ? 'accent' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.5}>
              {t('Мои', { context: 'стикеры' })}
            </Text>
          </Pressable>
        </View>
      )}
      {/* Раздел сменился — его плитки ещё строятся, а чужие под его вкладками не нужны */}
      {built !== null && built.section === section && <Tiles shelf={built} {...steady} />}
    </View>
  )
}

// То, что выбрано на вкладке
const Tiles = memo(function Tiles({ shelf, onEmoji, onSticker, onOwn, onError }: { shelf: Shelf } & Actions) {
  const room = useFreeWidth() - 16
  if (shelf.section === 'emoji') return <FaceGrid group={GROUPS.find((one) => one.id === shelf.group) ?? GROUPS[0]} room={room} onEmoji={onEmoji} />
  if (shelf.section === 'gifs' || shelf.set === 'own') {
    const kind = shelf.section === 'gifs' ? 'gifs' : 'stickers'
    return (
      <View key={kind} style={[s.fill, s.grid]}>
        <CollectionGrid kind={kind} width={room} onPick={(one) => onOwn(kind, one)} onError={onError} />
      </View>
    )
  }
  return (
    <ScrollView key={shelf.set} keyboardShouldPersistTaps="always" style={s.fill} contentContainerStyle={s.grid}>
      <Text size="s" tone="muted" style={s.note}>
        {t('Стикеры, {title}: нажатие сразу отправляет', { title: STICKER_SETS.find((one) => one.id === shelf.set)?.title ?? '' })}
      </Text>
      <StickerGrid set={shelf.set} width={room} onPick={onSticker} />
    </ScrollView>
  )
})

function FaceGrid({ group, room, onEmoji }: { group: FaceGroup; room: number; onEmoji: Actions['onEmoji'] }) {
  const onFace = useCallback((face: Face) => onEmoji(face.text, face.spaced), [onEmoji])
  const columns = Math.floor(room / TILE)
  return (
    <FlatList
      key={group.id + columns}
      testID="emoji-grid"
      data={group.faces}
      numColumns={columns}
      keyExtractor={(face) => face.text}
      keyboardShouldPersistTaps="always"
      initialNumToRender={6}
      windowSize={5}
      contentContainerStyle={s.grid}
      ListHeaderComponent={
        <Text size="s" tone="muted" style={s.note}>
          {group.note}
        </Text>
      }
      renderItem={({ item }) => <FaceTile face={item} side={Math.floor(room / columns)} onPick={onFace} />}
    />
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  sections: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  section: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
  tabs: { flexDirection: 'row', gap: 2, paddingHorizontal: 8, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  // Наборов стикеров немного: вкладки своей ширины, слева
  setTab: { flex: 0, width: 54 },
  ownTab: { flex: 0, paddingHorizontal: 14 },
  setPicture: { width: 32, height: 32 },
  note: { paddingHorizontal: 6, paddingTop: 8, paddingBottom: 4 },
  grid: { paddingHorizontal: 8, paddingBottom: 8 },
  tile: { height: TILE, alignItems: 'center', justifyContent: 'center' }
})
