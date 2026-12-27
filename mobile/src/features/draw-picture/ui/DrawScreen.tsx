import { useRef, useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { COLORS, SIZES, type BrushSize } from '@/features/draw-picture'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { DrawView, finishDrawing, type DrawHandle, type Drawn } from '~/shared/native'
import { Button, ErrorText, Icon, IconButton, Text, useColors } from '~/shared/ui'
import { SHADES } from '../config/shades'

// Что под рисунком: выбранная к отправке картинка (ticket), файл (path) или ничего — чистый лист
export type DrawBase = { ticket?: string; path?: string }

interface Props {
  base: DrawBase
  // Рисунок готов: ярлык, под которым он лежит у системы
  onDone: (ticket: string) => void
  onClose: () => void
}

// Экран рисования. Линии ведёт сам Android (DrawView), здесь — чем рисовать, отменить и «Готово»
export function DrawScreen({ base, onDone, onClose }: Props) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const sheet = useRef<DrawHandle>(null)
  const [made, setMade] = useState<Drawn>({ done: 0, undone: 0, drawn: false })
  const [eraser, setEraser] = useState(false)
  const [color, setColor] = useState(COLORS[3].color)
  const [brush, setBrush] = useState<BrushSize>(SIZES[1])
  const [more, setMore] = useState(false)
  // Нарисованное не выбрасываем молча: и крестик, и «Назад» сначала спрашивают
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const blank = base.ticket === undefined && base.path === undefined
  const basic = COLORS.some((one) => one.color === color)

  const leave = () => {
    if (made.done > 0) setAsking(true)
    else onClose()
  }
  const pick = (next: string) => {
    setColor(next)
    setEraser(false)
  }
  const done = () => run(async () => onDone(await finishDrawing(sheet.current!)))

  return (
    <Modal animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={leave}>
      <View testID="draw" style={[s.fill, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={[s.bar, { borderColor: c.border }]}>
          <IconButton name="Close" label={t('Закрыть рисование')} testID="draw-close" color={c.text} onPress={leave} />
          <View style={s.fill} />
          <IconButton name="Undo" size={44} label={t('Отменить', { context: 'рисование' })} testID="draw-undo" disabled={made.done === 0} onPress={() => void sheet.current?.undo()} />
          <IconButton name="Redo" size={44} label={t('Вернуть')} testID="draw-redo" disabled={made.undone === 0} onPress={() => void sheet.current?.redo()} />
          <IconButton name="Trash" size={44} label={t('Очистить')} testID="draw-clear" disabled={!made.drawn} onPress={() => void sheet.current?.clear()} />
          <Button testID="draw-done" disabled={!made.drawn || busy || asking} onPress={done}>
            {t('Готово')}
          </Button>
        </View>

        <View style={[s.stage, { backgroundColor: c.field }]}>
          <DrawView
            ref={sheet}
            testID="draw-sheet"
            accessibilityLabel={t('Рисунок')}
            style={s.fill}
            base={base}
            eraser={eraser}
            ink={color}
            brush={brush.width}
            onChange={({ nativeEvent }) => setMade(nativeEvent)}
            onFail={({ nativeEvent }) => setFailed(nativeEvent.text)}
          />
        </View>

        {(failed ?? error) !== null && <ErrorText testID="draw-error" style={s.words}>{failed ?? error}</ErrorText>}
        {asking ? (
          <View style={s.asking} testID="draw-asking">
            <Text weight="medium" style={s.question}>
              {t('Выбросить рисунок?')}
            </Text>
            {/* Обе кнопки вместе: поодиночке они вставали бы в разные строки */}
            <View style={s.answers}>
              <Button variant="soft" testID="draw-keep" onPress={() => setAsking(false)}>
                {t('Рисовать дальше')}
              </Button>
              <Button variant="danger" testID="draw-discard" onPress={onClose}>
                {t('Выбросить')}
              </Button>
            </View>
          </View>
        ) : (
          <View style={s.tools}>
            {more && (
              <View style={s.shades} testID="draw-shades">
                {SHADES.map((row, at) => (
                  <View key={at} style={s.shadeRow}>
                    {row.map((shade) => (
                      <Pressable
                        key={shade}
                        testID={'draw-shade-' + shade.slice(1)}
                        accessibilityRole="button"
                        accessibilityLabel={t('Цвет {color}', { color: shade })}
                        onPress={() => {
                          pick(shade)
                          setMore(false)
                        }}
                        style={[s.shade, { backgroundColor: shade }]}
                      />
                    ))}
                  </View>
                ))}
              </View>
            )}
            <View style={s.row}>
              <Tool label={t('Кисть')} testID="draw-brush" selected={!eraser} onPress={() => setEraser(false)}>
                <Icon name="Brush" color={eraser ? c.textMuted : c.accent} />
              </Tool>
              <Tool label={t('Ластик: стирает только нарисованное')} testID="draw-eraser" selected={eraser} onPress={() => setEraser(true)}>
                <Icon name="Eraser" color={eraser ? c.accent : c.textMuted} />
              </Tool>
              <View style={[s.line, { backgroundColor: c.border }]} />
              {SIZES.map((one, at) => (
                <Tool key={one.id} label={one.title} testID={'draw-size-' + one.id} selected={one.id === brush.id} onPress={() => setBrush(one)}>
                  <View style={{ width: DOTS[at], height: DOTS[at], borderRadius: DOTS[at] / 2, backgroundColor: one.id === brush.id ? c.accent : c.textMuted }} />
                </Tool>
              ))}
              {blank && (
                <>
                  <View style={[s.line, { backgroundColor: c.border }]} />
                  <Tool label={t('Залить лист выбранным цветом')} testID="draw-fill" onPress={() => void sheet.current?.fill(color)}>
                    <Icon name="Fill" color={c.textMuted} />
                  </Tool>
                </>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={s.colors}>
              {COLORS.map((one) => (
                <Swatch key={one.color} color={one.color} label={one.title} selected={one.color === color} onPress={() => pick(one.color)} />
              ))}
              {/* Свой цвет: пока не выбран — палитра, потом он сам */}
              <Swatch color={basic ? null : color} label={t('Свой цвет')} selected={!basic} testID="draw-more" onPress={() => setMore(!more)} />
            </ScrollView>
          </View>
        )}
      </View>
    </Modal>
  )
}

const DOTS = [5, 10, 18]

function Tool({ label, selected = false, testID, onPress, children }: { label: string; selected?: boolean; testID: string; onPress: () => void; children: ReactNode }) {
  const c = useColors()
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} android_ripple={{ color: c.shadow }} onPress={onPress} style={[s.tool, selected && { backgroundColor: c.accentSoft }]}>
      {children}
    </Pressable>
  )
}

function Swatch({ color, label, selected, testID, onPress }: { color: string | null; label: string; selected: boolean; testID?: string; onPress: () => void }) {
  const c = useColors()
  return (
    <Pressable testID={testID ?? 'draw-color-' + color!.slice(1)} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress} style={[s.swatch, { borderColor: selected ? c.accent : 'transparent' }]}>
      <View style={[s.paint, { borderColor: c.border, backgroundColor: color ?? c.field }]}>{color === null && <Icon name="Palette" size={20} color={c.textMuted} />}</View>
    </Pressable>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 6, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  stage: { flex: 1, padding: 10 },
  words: { paddingHorizontal: 14, paddingTop: 8 },
  asking: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: 14 },
  question: { flexGrow: 1 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, maxWidth: '100%' },
  tools: { paddingVertical: 8, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  tool: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  line: { width: 1, height: 24, marginHorizontal: 5 },
  strip: { flexGrow: 0 },
  // Цвета помещаются в строку почти везде; на узком экране она прокручивается
  colors: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 10 },
  swatch: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3 },
  paint: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  shades: { paddingHorizontal: 12, gap: 4, alignSelf: 'center', width: '100%', maxWidth: 460 },
  shadeRow: { flexDirection: 'row', gap: 4 },
  shade: { flex: 1, height: 30, borderRadius: 6 }
})
