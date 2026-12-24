import { useEffect, useRef, useState } from 'react'
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { t } from '@/shared/lang'
import { restoreQr } from '@/shared/qr'
import { allowCamera, NO_CAMERA, readQrPicture, ScannerView } from '~/shared/native'
import { Button, ErrorText, Header, Sides, Text } from '~/shared/ui'

// Чтение QR-кода камерой или с картинки. Камера включена, только пока этот экран открыт; код находит сам телефон
export function ScanQrScreen({ onRead, onClose }: { onRead: (text: string) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  // Рамка помещается и тогда, когда телефон лежит на боку
  const frame = Math.min(width * 0.64, height * 0.4, 320)
  // null — человек ещё не ответил, можно ли Kot к камере
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const done = useRef(false)

  useEffect(() => {
    void allowCamera().then(setAllowed, () => setAllowed(false))
  }, [])

  const finish = (text: string) => {
    if (done.current) return
    done.current = true
    onRead(restoreQr(text))
    onClose()
  }

  const fromPicture = async () => {
    setError(null)
    try {
      const text = await readQrPicture()
      if (text === '') setError(t('На картинке не нашлось QR-кода. Возьмите картинку крупнее или чётче.'))
      else if (text !== null) finish(text)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const trouble = allowed === false ? t('{noCamera}. Код можно взять и с картинки.', { noCamera: NO_CAMERA }) : failure
  return (
    <Modal statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Sides>
        <View testID="qr-scan" style={s.fill}>
          <Header title={t('Сканировать QR')} onBack={onClose} />
          <View style={s.view}>
            {trouble !== null ? (
              <Text tone="onDark" testID="qr-camera-error" style={s.trouble}>
                {trouble}
              </Text>
            ) : (
              allowed === true && (
                <>
                  <ScannerView style={StyleSheet.absoluteFill} onRead={({ nativeEvent }) => finish(nativeEvent.text)} onFail={({ nativeEvent }) => setFailure(nativeEvent.text)} />
                  <View pointerEvents="none" style={[s.frame, { width: frame }]} />
                </>
              )
            )}
          </View>
          <View style={[s.foot, { paddingBottom: insets.bottom + 16 }]}>
            <Text size="s" tone="muted" style={s.center}>
              {t('Наведите камеру на QR-код или возьмите его с картинки, например со снимка экрана.')}
            </Text>
            {error !== null && <ErrorText testID="qr-error" style={s.center}>{error}</ErrorText>}
            <Button variant="soft" icon="Image" testID="qr-picture" onPress={() => void fromPicture()}>
              {t('Взять с картинки')}
            </Button>
          </View>
        </View>
      </Sides>
    </Modal>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  view: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000', overflow: 'hidden' },
  // Рамка только подсказывает, куда навести: код читается по всему кадру
  frame: { aspectRatio: 1, borderRadius: 24, borderWidth: 3, borderColor: '#ffffffcc' },
  trouble: { padding: 32, textAlign: 'center' },
  foot: { padding: 16, gap: 12, alignItems: 'center' },
  center: { textAlign: 'center' }
})
