import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { t } from '@/shared/lang'
import { closeCamera, openCamera, savedCamera } from '@/shared/lib'
import { Button, cx, Dialog, ErrorText, ImageIcon, LiveVideo, Text } from '@/shared/ui'
import { frameOf, readQr, readQrFile } from './decode'
import s from './Qr.module.css'

// Как часто смотреть в кадр камеры, мс. Чаще — только больше работы, код и так читается за доли секунды
const EVERY = 250
// Кадр камеры перед поиском кода уменьшается до стольких точек: так поиск быстрее, а код на экране телефона ещё читается
const CAMERA_SIDE = 960

interface Props {
  onRead: (text: string) => void
  onClose: () => void
}

type Camera = { state: 'starting' } | { state: 'on'; stream: MediaStream } | { state: 'off'; error: string }

// Открывает камеру, выбранную в настройках. Если её больше нет — любую
async function startCamera(): Promise<MediaStream> {
  const chosen = savedCamera()
  try {
    return await openCamera(chosen)
  } catch (err) {
    if (chosen === null) throw err
    return await openCamera(null)
  }
}

// Чтение QR-кода: камерой или с картинки — файлом, снимком экрана из буфера (Ctrl+V) или перетаскиванием.
// Камера включается, только когда окно открыто, и гаснет, как только код прочитан или окно закрыли
export function ScanQrDialog({ onRead, onClose }: Props) {
  const [camera, setCamera] = useState<Camera>({ state: 'starting' })
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const done = useRef(false)

  const finish = useCallback(
    (text: string) => {
      if (done.current) return
      done.current = true
      onRead(text)
      onClose()
    },
    [onRead, onClose]
  )

  // Камера: включается при открытии, выключается при закрытии окна
  useEffect(() => {
    let alive = true
    let opened: MediaStream | null = null
    startCamera().then(
      (stream) => {
        if (!alive) return closeCamera(stream)
        opened = stream
        setCamera({ state: 'on', stream })
      },
      (err: Error) => alive && setCamera({ state: 'off', error: err.message })
    )
    return () => {
      alive = false
      if (opened !== null) closeCamera(opened)
    }
  }, [])

  // Кадры камеры: несколько раз в секунду ищем в них код. Нашли — камеру сразу гасим
  const stream = camera.state === 'on' ? camera.stream : null
  useEffect(() => {
    if (stream === null) return
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    void video.play().catch(() => {})
    const timer = setInterval(() => {
      if (video.videoWidth === 0) return
      const frame = frameOf(video, video.videoWidth, video.videoHeight, CAMERA_SIDE)
      const text = frame === null ? null : readQr(frame)
      if (text === null) return
      clearInterval(timer)
      closeCamera(stream)
      finish(text)
    }, EVERY)
    return () => {
      clearInterval(timer)
      video.srcObject = null
    }
  }, [stream, finish])

  const fromImage = useCallback(
    async (image: Blob) => {
      setError(null)
      try {
        const text = await readQrFile(image)
        if (text === null) setError(t('На картинке не нашлось QR-кода. Возьмите картинку крупнее или чётче.'))
        else finish(text)
      } catch {
        setError(t('Эту картинку не открыть. Подходят JPEG, PNG, WebP и GIF.'))
      }
    },
    [finish]
  )

  // Снимок экрана из буфера: Ctrl+V, пока окно открыто
  useEffect(() => {
    const paste = (evt: ClipboardEvent) => {
      const image = [...(evt.clipboardData?.files ?? [])].find((file) => file.type.startsWith('image/'))
      if (image === undefined) return
      evt.preventDefault()
      void fromImage(image)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [fromImage])

  const drop = (evt: DragEvent<HTMLDivElement>) => {
    evt.preventDefault()
    setOver(false)
    const image = [...evt.dataTransfer.files].find((file) => file.type.startsWith('image/'))
    if (image === undefined) setError(t('Перетащите картинку: JPEG, PNG, WebP или GIF.'))
    else void fromImage(image)
  }

  return (
    <Dialog title={t('Сканировать QR')} onClose={onClose}>
      <div
        className={cx(s.scan, over && s.over)}
        data-testid="qr-scan"
        data-camera={camera.state}
        onDragOver={(evt) => {
          evt.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <div className={s.view}>
          {camera.state === 'on' && <LiveVideo stream={camera.stream} mirrored fit="cover" className={s.video} data-testid="qr-video" />}
          {camera.state === 'starting' && (
            <Text tone="muted" className={s.placeholder}>
              {t('Включаю камеру…')}
            </Text>
          )}
          {camera.state === 'off' && (
            <Text tone="muted" className={s.placeholder} data-testid="qr-camera-error">
              {camera.error}
            </Text>
          )}
          {camera.state === 'on' && <span className={s.frame} aria-hidden="true" />}
        </div>
        <Text tone="muted" size="s">
          {t('Наведите камеру на QR-код. Или возьмите его с картинки: снимок экрана вставьте сюда (Ctrl+V), файл перетащите в это окно или выберите кнопкой.')}
        </Text>
        {error !== null && <ErrorText data-testid="qr-error">{error}</ErrorText>}
        <div>
          <Button variant="soft" className={s.button} data-testid="qr-file-choose" onClick={() => input.current?.click()}>
            <ImageIcon size={18} />
            {t('Картинка с компьютера')}
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          data-testid="qr-file"
          onChange={(evt) => {
            const file = evt.target.files?.[0]
            evt.target.value = ''
            if (file !== undefined) void fromImage(file)
          }}
        />
      </div>
    </Dialog>
  )
}
