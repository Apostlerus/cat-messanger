import { useRef, useState } from 'react'
import { Image, Modal, StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path } from 'react-native-svg'
import { t } from '@/shared/lang'
import { ZoomView, type Portrait, type Square } from '~/shared/native'
import { Button, ErrorText, Row, Text, useColors } from '~/shared/ui'

interface Props {
  source: Portrait
  busy: boolean
  error: string | null
  onCancel: () => void
  onSave: (square: Square) => void
}

// От круга до края места под картинку
const EDGE = 20

// Выбрать, что попадёт в кружок: картинку двигают и увеличивают пальцами, а круг стоит на месте. Что в нём видно, то и
// станет аватаркой
export function AvatarCrop({ source, busy, error, onCancel, onSave }: Props) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [place, setPlace] = useState({ width: 0, height: 0 })
  // Какой квадрат картинки сейчас в круге. До первого движения — середина
  const least = Math.min(source.width, source.height)
  const square = useRef<Square>({ x: (source.width - least) / 2, y: (source.height - least) / 2, side: least })
  const side = Math.max(0, Math.min(place.width, place.height) - 2 * EDGE)
  // На боку высоты мало: пояснение и кнопки встают сбоку
  const across = width > height
  return (
    <Modal statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={busy ? undefined : onCancel}>
      <StatusBar barStyle="light-content" />
      <View testID="avatar-crop" style={[s.fill, { backgroundColor: '#000000', flexDirection: across ? 'row' : 'column', paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={[s.fill, { marginTop: insets.top, marginBottom: across ? insets.bottom : 0 }]} onLayout={({ nativeEvent }) => setPlace(nativeEvent.layout)}>
          {side > 0 && (
            <>
              <ZoomView testID="avatar-zoom" accessibilityLabel={t('Аватарка')} picture={[source.width, source.height]} frame={side} style={s.fill} onCrop={({ nativeEvent }) => (square.current = nativeEvent)}>
                <Image source={{ uri: 'data:' + source.mime + ';base64,' + source.data }} resizeMode="contain" style={s.fill} />
              </ZoomView>
              {/* С запасом: размеры экрана не целые, и у края оставалась бы светлая полоска */}
              <Mask width={place.width} height={place.height} side={side} />
            </>
          )}
        </View>
        {/* Сбоку она начинается под часами: значки вверху белые, и на светлом их не видно */}
        <View style={[s.panel, { backgroundColor: c.bg, paddingBottom: insets.bottom + 16 }, across && s.beside, across && { marginTop: insets.top }]}>
          <Text size="s" tone="muted">
            {t('Двигайте картинку пальцем, увеличивайте двумя.')}
            {source.animated && t(' Анимация останется анимацией.')}
            {source.flattened && ' ' + t('Анимация больше 2 МБ: аватаркой станет её первый кадр.')}
          </Text>
          {error !== null && <ErrorText testID="avatar-error">{error}</ErrorText>}
          <Row>
            <Button testID="avatar-save" disabled={busy || side === 0} onPress={() => onSave(square.current)}>
              {t('Поставить')}
            </Button>
            <Button variant="soft" testID="avatar-cancel" disabled={busy} onPress={onCancel}>
              {t('Отмена')}
            </Button>
          </Row>
        </View>
      </View>
    </Modal>
  )
}

// Всё, что в кружок не попадёт, затемнено
function Mask({ width, height, side }: { width: number; height: number; side: number }) {
  const [x, y, r] = [width / 2, height / 2, side / 2]
  return (
    <Svg width={width + 2} height={height + 2} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Path d={`M0 0H${width + 2}V${height + 2}H0ZM${x - r} ${y}a${r} ${r} 0 1 0 ${side} 0a${r} ${r} 0 1 0 ${-side} 0Z`} fill="#000000" fillOpacity={0.6} fillRule="evenodd" />
      <Circle cx={x} cy={y} r={r} fill="none" stroke="#ffffff" strokeOpacity={0.8} strokeWidth={2} />
    </Svg>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  panel: { paddingTop: 14, paddingHorizontal: 18 },
  beside: { width: 280, justifyContent: 'flex-end' }
})
