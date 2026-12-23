import { useMemo, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { t } from '@/shared/lang'
import { qrModules, qrPath } from '@/shared/qr'
import { Button, Sheet, Text } from '~/shared/ui'

// Белая рамка вокруг кода в клетках: по правилам QR не меньше четырёх, иначе камера не находит края
const MARGIN = 4

interface Props {
  // Что зашифровать: адрес, приглашение, запрос или ответ на подключение
  text: string
  // Что это: «Мой адрес», «Приглашение в чат»
  title: string
  // Кому показывать и что тот должен нажать
  hint: string
  testID?: string
}

// Кнопка «QR-код»: открывает панель с крупным кодом строки
export function ShowQrButton({ text, title, hint, testID }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="soft" icon="Qr" testID={testID} onPress={() => setOpen(true)}>
        {t('QR-код')}
      </Button>
      {open && (
        <Sheet onClose={() => setOpen(false)} testID="qr-show">
          <View style={s.body}>
            <Text size="l" weight="bold">
              {title}
            </Text>
            <QrCode text={text} />
            <Text size="s" tone="muted" style={s.hint}>
              {hint}
            </Text>
          </View>
        </Sheet>
      )}
    </>
  )
}

// Чёрный код на белом в любой теме: светлый на тёмном читают не все
function QrCode({ text }: { text: string }) {
  const { width, height } = useWindowDimensions()
  const rows = useMemo(() => qrModules(text), [text])
  const side = rows.length + MARGIN * 2
  // Сторона кода — целое число точек на клетку: дробные края камера читает хуже
  const size = Math.max(side, Math.floor(Math.min(width - 64, height * 0.55, 360) / side) * side)
  return (
    <View testID="qr-code" accessible accessibilityLabel={t('QR-код')} style={s.paper}>
      <Svg width={size} height={size} viewBox={`0 0 ${side} ${side}`}>
        <Rect width={side} height={side} fill="#ffffff" />
        <Path d={qrPath(rows, MARGIN)} fill="#000000" />
      </Svg>
    </View>
  )
}

const s = StyleSheet.create({
  body: { alignItems: 'center', gap: 12, paddingBottom: 12 },
  paper: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#ffffff' },
  hint: { textAlign: 'center' }
})
