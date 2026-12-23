import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '@/shared/lang'
import {
  closeCamera,
  closeMicrophone,
  listCameras,
  listMicrophones,
  openCamera,
  openMicrophone,
  saveCamera,
  savedCamera,
  saveMicrophone,
  savedMicrophone,
  type CameraInfo,
  type MicrophoneInfo
} from '@/shared/lib'
import { Button, ErrorText, Field, LiveVideo, Meter, Select, Text } from '@/shared/ui'
import { Loudness } from '../lib/loudness'
import s from './CallDevicesSettings.module.css'

// Камера и микрофон для звонков: какие брать и проверка, что они работают.
// Выбор запоминается на этом устройстве; звонок берёт его, когда начинается.
// Сами камера и микрофон включаются только по кнопке «Проверить» и выключаются, когда проверку закончили
export function CallDevicesSettings() {
  const [mics, setMics] = useState<MicrophoneInfo[] | null>(null)
  const [cameras, setCameras] = useState<CameraInfo[] | null>(null)
  const [mic, setMic] = useState(savedMicrophone)
  const [camera, setCamera] = useState<string | null>(savedCamera)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const [nextMics, nextCameras] = await Promise.all([listMicrophones(), listCameras()])
      setMics(nextMics)
      setCameras(nextCameras)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [])

  // Подключили или отключили устройство — список обновляется сам
  useEffect(() => {
    reload()
    navigator.mediaDevices.addEventListener('devicechange', reload)
    return () => navigator.mediaDevices.removeEventListener('devicechange', reload)
  }, [reload])

  // Камера ещё не выбрана — показываем ту, что звонок возьмёт первой
  const shownCamera = camera !== null && cameras !== null && cameras.some(({ id }) => id === camera) ? camera : cameras !== null && cameras.length > 0 ? cameras[0].id : ''

  return (
    <div data-testid="call-devices">
      <Field label={t('Микрофон')} htmlFor="settings-mic">
        <Select
          block
          id="settings-mic"
          data-testid="settings-mic"
          value={mic}
          disabled={mics === null || mics.length === 0}
          onChange={(evt) => {
            saveMicrophone(evt.target.value)
            setMic(evt.target.value)
          }}
        >
          {mics === null && <option value={mic}>…</option>}
          {mics !== null && mics.length === 0 && <option value={mic}>{t('Микрофонов не найдено')}</option>}
          {mics !== null &&
            mics.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </Select>
      </Field>
      {mics !== null && mics.length > 0 && <MicCheck id={mic} onError={setError} onOpened={reload} />}

      <Field label={t('Камера')} htmlFor="settings-camera">
        <Select
          block
          id="settings-camera"
          data-testid="settings-camera"
          value={shownCamera}
          disabled={cameras === null || cameras.length === 0}
          onChange={(evt) => {
            saveCamera(evt.target.value)
            setCamera(evt.target.value)
          }}
        >
          {cameras === null && <option value="">…</option>}
          {cameras !== null && cameras.length === 0 && <option value="">{t('Камер не найдено')}</option>}
          {cameras !== null &&
            cameras.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </Select>
      </Field>
      {cameras !== null && cameras.length > 0 && <CameraCheck id={shownCamera} onError={setError} onOpened={reload} />}

      {error !== null && <ErrorText data-testid="call-devices-error">{error}</ErrorText>}
      <Text tone="muted" size="s" className={s.note}>
        {t('Во время звонка микрофон и камеру меняют кнопкой с шестерёнкой в самом звонке. Здесь выбирают, с каких начинать.')}
      </Text>
    </div>
  )
}

interface CheckProps {
  id: string
  onError: (text: string | null) => void
  // Устройство включилось: теперь браузер называет устройства по именам, список стоит перечитать
  onOpened: () => void
}

// Включённое для проверки устройство. Держит его в ref, а не только в состоянии: при закрытии окна посреди
// проверки React состояние уже не обновляет, а камеру и микрофон выключить надо. Включение, которое закончилось
// после того, как проверку закончили или начали заново, сразу гасит открытое
function useCheck(open: (id: string) => Promise<MediaStream>, close: (stream: MediaStream) => void, onError: (text: string | null) => void, onOpened: () => void) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [busy, setBusy] = useState(false)
  const live = useRef<MediaStream | null>(null)
  // Номер попытки: устаревшая попытка своё устройство не показывает, а выключает
  const attempt = useRef(0)

  const stop = useCallback(() => {
    attempt.current++
    if (live.current !== null) close(live.current)
    live.current = null
    setStream(null)
    setBusy(false)
  }, [close])

  const start = useCallback(
    async (id: string) => {
      stop()
      const mine = attempt.current
      setBusy(true)
      onError(null)
      try {
        const opened = await open(id)
        if (mine !== attempt.current) {
          close(opened)
          return
        }
        live.current = opened
        setStream(opened)
        onOpened()
      } catch (err) {
        if (mine === attempt.current) onError((err as Error).message)
      } finally {
        if (mine === attempt.current) setBusy(false)
      }
    },
    [open, close, stop, onError, onOpened]
  )

  // Окно закрыли посреди проверки
  useEffect(() => stop, [stop])
  return { stream, busy, start, stop }
}

// Проверка микрофона: включить его и показывать громкость, пока не нажмут «Закончить»
function MicCheck({ id, onError, onOpened }: CheckProps) {
  const { stream, busy, start, stop } = useCheck(openMicrophone, closeMicrophone, onError, onOpened)
  const [level, setLevel] = useState(0)
  const [silent, setSilent] = useState(false)

  // Выбрали другой микрофон во время проверки — проверяем его
  const checking = stream !== null
  const checkingNow = useRef(checking)
  checkingNow.current = checking
  useEffect(() => {
    if (checkingNow.current) start(id)
  }, [id, start])

  // Пока идёт проверка, меряем громкость
  useEffect(() => {
    if (stream === null) return
    const meter = new Loudness(stream, setSilent)
    const timer = window.setInterval(() => setLevel(meter.value), 100)
    return () => {
      window.clearInterval(timer)
      meter.stop()
      setLevel(0)
      setSilent(false)
    }
  }, [stream])

  return (
    <div className={s.check}>
      <Button variant="soft" size="s" disabled={busy} data-testid="settings-mic-check" onClick={() => (checking ? stop() : start(id))}>
        {checking ? t('Закончить проверку') : t('Проверить микрофон')}
      </Button>
      {checking && (
        <div className={s.live} data-testid="settings-mic-live">
          <Meter label={t('Громкость микрофона')} value={level} data-testid="settings-mic-level" />
          <Text tone={silent ? 'warning' : 'muted'} size="s">
            {silent ? t('Микрофон молчит. Выберите другой или проверьте кнопку на самом микрофоне') : t('Скажите что-нибудь: полоска должна шевелиться')}
          </Text>
        </div>
      )}
    </div>
  )
}

const openChosenCamera = (id: string) => openCamera(id === '' ? null : id)

// Проверка камеры: показать её картинку, пока не нажмут «Закончить»
function CameraCheck({ id, onError, onOpened }: CheckProps) {
  const { stream, busy, start, stop } = useCheck(openChosenCamera, closeCamera, onError, onOpened)

  const checking = stream !== null
  const checkingNow = useRef(checking)
  checkingNow.current = checking
  useEffect(() => {
    if (checkingNow.current) start(id)
  }, [id, start])

  return (
    <div className={s.check}>
      <Button variant="soft" size="s" disabled={busy} data-testid="settings-camera-check" onClick={() => (checking ? stop() : start(id))}>
        {checking ? t('Закончить проверку') : t('Проверить камеру')}
      </Button>
      {stream !== null && <LiveVideo stream={stream} mirrored fit="cover" className={s.preview} data-testid="settings-camera-preview" />}
    </div>
  )
}
