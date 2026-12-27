import { useState } from 'react'
import { Image, Pressable, StyleSheet, View } from 'react-native'
import { t } from '@/shared/lang'
import { useAction } from '@/shared/lib'
import { pickWallpaper } from '~/shared/native'
import { Button, ErrorText, PAPER_TITLES, PaperFill, radius, Row, Text, useTheme, type WallpaperId } from '~/shared/ui'

const GAP = 10
// Уже образец не делаем: на нём не разглядеть рисунка. Остаток строки образцы делят между собой
const LEAST = 100
const HEIGHT = 84

// Фон под лентой: готовые и своя картинка. Образцы показывают, как фон выглядит в нынешней теме
export function WallpaperChooser() {
  const { wallpaper, picture, chooseWallpaper } = useTheme()
  const { busy, error, run } = useAction()
  const [room, setRoom] = useState(0)
  const row = Math.max(3, Math.floor((room + GAP) / (LEAST + GAP)))
  const width = Math.floor((room - GAP * (row - 1)) / row)
  // Передумали выбирать — остаётся прежний
  const pick = () => void run(pickWallpaper, (chosen) => chosen !== null && chooseWallpaper('custom', chosen))

  return (
    <View onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}>
      {room > 0 && (
        <View accessibilityRole="radiogroup" accessibilityLabel={t('Фон чата')} style={s.grid}>
          {(Object.keys(PAPER_TITLES) as (keyof typeof PAPER_TITLES)[]).map((id) => (
            <Swatch key={id} id={id} title={PAPER_TITLES[id]} width={width} selected={id === wallpaper} onPress={() => chooseWallpaper(id)} />
          ))}
          {/* Своя картинка: уже выбранная — образцом, иначе пустой образец, по которому открывается галерея */}
          <Swatch id="custom" title={picture === null ? t('Своя картинка…') : t('Своя картинка')} width={width} selected={wallpaper === 'custom'} onPress={() => (busy ? undefined : picture === null ? pick() : chooseWallpaper('custom'))} />
        </View>
      )}
      <Row>
        <Button variant="soft" testID="wallpaper-pick" disabled={busy} onPress={pick}>
          {picture === null ? t('Выбрать картинку…') : t('Выбрать другую картинку…')}
        </Button>
      </Row>
      {error !== null && <ErrorText testID="wallpaper-error">{error}</ErrorText>}
    </View>
  )
}

interface SwatchProps {
  id: WallpaperId
  title: string
  width: number
  selected: boolean
  onPress: () => void
}

// Образец: сам фон, два пузыря на нём и подпись
function Swatch({ id, title, width, selected, onPress }: SwatchProps) {
  const { colors: c, picture, paper } = useTheme()
  const own = id === 'custom' && picture !== null
  return (
    <Pressable testID={'wallpaper-' + id} accessibilityRole="radio" accessibilityLabel={title} accessibilityState={{ checked: selected }} android_ripple={{ color: c.shadow }} onPress={onPress} style={{ width }}>
      <View style={[s.picture, { borderColor: selected ? c.accentFill : c.border, borderWidth: selected ? 2 : 1 }]}>
        {own ? (
          <>
            <Image source={{ uri: picture }} resizeMode="cover" fadeDuration={0} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: c.wallpaperDim }]} />
          </>
        ) : (
          <PaperFill paper={paper(id === 'custom' ? 'plain' : id)} width={width} height={HEIGHT} />
        )}
        <View style={[s.bubble, s.theirs, { backgroundColor: c.bubbleIn }]} />
        <View style={[s.bubble, s.mine, { backgroundColor: c.bubbleOut }]} />
      </View>
      {/* Образцы стоят по три в ряд: крупнее подпись переносилась бы посреди слова */}
      <Text size="xs" tone={selected ? 'accent' : 'normal'} numberOfLines={2} maxFontSizeMultiplier={1.4} style={s.title}>
        {title}
      </Text>
    </Pressable>
  )
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginTop: 6 },
  picture: { height: HEIGHT, borderRadius: radius.m, overflow: 'hidden' },
  bubble: { position: 'absolute', height: 14, borderRadius: 7 },
  theirs: { top: 18, left: 8, width: '46%' },
  mine: { bottom: 18, right: 8, width: '38%' },
  title: { textAlign: 'center', paddingVertical: 4 }
})
