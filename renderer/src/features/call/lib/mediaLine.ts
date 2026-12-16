import { type CallSignal } from '@/entities/call'

// Через эти серверы устройство узнаёт свой внешний адрес, чтобы собеседник мог слать звук и видео прямо ему.
// Они видят адрес и то, что программа его спросила; ни собеседника, ни разговора через них не проходит.
// Сервера, который пересылал бы разговор (TURN), нет: если прямого пути нет, звонок не состоится
const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]

// Просьба к собеседнику: слать звук кусками по 10 мс, а не по 20, как Chromium делает сам. Кусок нельзя отправить,
// пока он не набрался, и запас на приёме тоже считается кусками, поэтому короткие доходят раньше примерно на 15 мс.
// Плата — вдвое больше пакетов, а в каждом свой заголовок. Короче 10 мс Opus в WebRTC не умеет
const SHORT_FRAMES = 'a=ptime:10\r\n'

// Ставит эту просьбу в звуковой раздел описания. Делается и со своим описанием, и с чужим: сборки до 0.6.0
// пишут её в самый конец, а там теперь раздел видео
export const withShortFrames = (sdp: string) =>
  sdp.replace(/^a=ptime:.*\r\n/gm, '').replace(/^m=audio[^]*?(?=^m=|$(?![^]))/m, (section) => section + SHORT_FRAMES)

// Больше этого на видео не тратим, бит в секунду. Без своего предела Chromium выводит его из размера картинки.
// Там, где H.264 сжимает процессор, разговор начинается с маленькой картинки, предел у неё маленький, и вырасти
// она уже не может: в опыте осталась 180p на свободном канале
const VIDEO_RATE = 2_500_000

// Пределы скорости картинки, бит/с: с камеры и с экрана
export interface VideoRates {
  camera: number
  screen: number
}

async function limitRate(video: RTCRtpSender, rate: number) {
  const parameters = video.getParameters()
  for (const encoding of parameters.encodings) encoding.maxBitrate = rate
  // Откажет — видео будет мельче, а разговору это не мешает
  await video.setParameters(parameters).catch(() => {})
}

// Показ экрана: ширина картинки по тому, сколько канал пропускает наверх. Экран с мелким текстом в полном размере
// даёт огромные кадры: на узком канале они забивают его целиком, и пропадает голос (замеры в docs/decisions.md).
// Сам Chromium экран не уменьшает, он только реже шлёт кадры. Поэтому начинаем с маленькой картинки
// и растём, когда канал позволяет. Порог — сколько бит в секунду нужно для этой ширины
const SCREEN_STEPS = [
  { width: 1920, rate: 1_500_000 },
  { width: 1280, rate: 700_000 },
  { width: 960, rate: 0 }
]
// Вверх — когда канал позволяет картинку крупнее столько секунд подряд. Вниз — сразу, как только канала стало
// меньше трёх четвертей порога нынешней ступени. Без этого запаса картинка прыгала между ступенями
const SCREEN_GROW_AFTER = 3
const SCREEN_SHRINK = 0.75

// Уменьшить картинку экрана до ширины ступени step; null — не уменьшать (камера)
async function scale(video: RTCRtpSender, step: number | null, track: MediaStreamTrack | null) {
  const width = track === null ? 0 : (track.getSettings().width ?? 0)
  const by = step === null || width === 0 ? 1 : Math.max(1, width / SCREEN_STEPS[step].width)
  const parameters = video.getParameters()
  // Камере, которую экран не уменьшал, ничего не ставим: всё как до показа экрана. Размер чужой картинки, которую
  // пересылает организатор группового звонка, неизвестен: её не уменьшаем
  const same = (encoding: RTCRtpEncodingParameters) => (encoding.scaleResolutionDownBy ?? 1) === by && (by !== 1 || step === null || width === 0)
  if (parameters.encodings.every(same)) return
  for (const encoding of parameters.encodings) encoding.scaleResolutionDownBy = by
  await video.setParameters(parameters).catch(() => {})
}

// H.264 первым: его сжимает видеокарта, процессор почти не занят. На узком канале звук рядом с ним страдает
// меньше, чем рядом с VP8 и VP9 (замеры в docs/decisions.md). Остальные остаются на случай, если его нет
function preferH264(video: RTCRtpTransceiver) {
  const codecs = RTCRtpReceiver.getCapabilities('video')?.codecs ?? []
  const isH264 = ({ mimeType }: { mimeType: string }) => mimeType.toLowerCase() === 'video/h264'
  video.setCodecPreferences([...codecs.filter(isH264), ...codecs.filter((codec) => !isH264(codec))])
}

export interface LineOptions {
  // Сообщение, которое надо передать окну собеседника
  onSignal: (data: CallSignal) => void
  // talking — звук идёт; lost — пропал, браузер ищет путь заново; failed — путь не найден
  onState: (state: 'talking' | 'lost' | 'failed') => void
  // Умеет ли собеседник видео. Становится известно, когда окна договорились
  onVideo: (possible: boolean) => void
  // Картинка собеседника; null — его камера выключена. screen — он показывает экран, а не камеру
  onPicture: (stream: MediaStream | null, screen: boolean) => void
  // Пришёл голос собеседника. В колонки он уже идёт, здесь — для того, кто сводит голоса
  onVoice: (stream: MediaStream) => void
}

// Звук и видео одного разговора: свой микрофон и своя камера собеседнику, его голос — в колонки, его картинка —
// на экран. Идёт напрямую между устройствами (WebRTC) и шифруется. Отпечатки ключей этого шифра стоят в offer
// и answer, а те доходят по соединению, на котором собеседник доказал, кто он (core/calls.js).
//
// Место под видео есть в разговоре с самого начала, даже если обе камеры выключены. Поэтому камеру включают
// и выключают без новых переговоров, и звук при этом не прерывается. На то же место встаёт показ экрана:
// камера и экран по очереди. О своей картинке окно сообщает собеседнику словами: по самому видео выключенную
// камеру не отличить от пропавшей связи, а экран от камеры
export class MediaLine {
  private readonly connection = new RTCPeerConnection({ iceServers: ICE_SERVERS })
  private readonly speaker = new Audio()
  private readonly audio: RTCRtpSender
  // Голос собеседника, как он пришёл; null — ещё не пришёл
  voice: MediaStream | null = null
  // Место под видео; null — ещё не договорились или собеседник видео не умеет
  private video: RTCRtpSender | null = null
  private picture: MediaStream | null = null
  // Что собеседник сейчас показывает: последнее его сообщение о картинке
  private seen: { picture: MediaStream | null; screen: boolean } = { picture: null, screen: false }
  // Пределы скорости картинки с камеры и экрана. В групповом звонке ниже: организатор шлёт картинку каждому участнику
  private rates: VideoRates = { camera: VIDEO_RATE, screen: VIDEO_RATE }
  // Сказано ли собеседнику, что на месте видео экран. У организатора группового звонка одна и та же чужая картинка
  // бывает то камерой, то экраном: сама дорожка при этом не меняется
  private sentScreen = false
  // Что слать на место видео: картинку с камеры, экран или ничего. Последнее желание; ставится по очереди
  private shown: { track: MediaStreamTrack | null; screen: boolean }
  private showing: Promise<void> = Promise.resolve()
  // Подстройка ширины экрана под канал: таймер и сколько раз подряд канал позволял картинку крупнее
  private fitting: number | undefined
  private roomy = 0
  // Сообщения собеседника разбираются строго по очереди: адрес нельзя принять раньше описания
  private queue: Promise<void> = Promise.resolve()
  private closed = false

  constructor(
    private readonly mic: MediaStream,
    video: MediaStreamTrack | null,
    screen: boolean,
    private options: LineOptions
  ) {
    this.shown = { track: video, screen }
    const { connection, speaker } = this
    this.audio = connection.addTrack(mic.getAudioTracks()[0], mic)
    connection.onicecandidate = ({ candidate }) => {
      if (candidate !== null) this.options.onSignal({ type: 'ice', candidate: candidate.toJSON() })
    }
    connection.ontrack = ({ track }) => {
      if (track.kind === 'video') {
        this.picture = new MediaStream([track])
        return
      }
      this.voice = new MediaStream([track])
      speaker.srcObject = this.voice
      speaker.play().catch(() => {})
      this.options.onVoice(this.voice)
    }
    connection.onconnectionstatechange = () => {
      if (this.closed) return
      const state = connection.connectionState
      if (state === 'connected') this.options.onState('talking')
      else if (state === 'disconnected') this.options.onState('lost')
      else if (state === 'failed') this.options.onState('failed')
    }
  }

  // Начать договариваться о пути. Это делает тот, кто звонил
  offer() {
    this.run(async () => {
      // Тот же поток, что у звука: по нему браузер собеседника сводит губы с голосом
      preferH264(this.connection.addTransceiver('video', { direction: 'sendrecv', streams: [this.mic] }))
      await this.connection.setLocalDescription()
      this.describe()
    })
  }

  // Теперь об этом разговоре рассказывать другому: разговор вдвоём стал групповым
  handTo(options: LineOptions) {
    this.options = options
  }

  // Сообщение окна собеседника
  take(data: CallSignal) {
    this.run(async () => {
      if (data.type === 'ice') {
        // Адрес без описания мог остаться только от прошлого входа в групповой звонок
        if (this.connection.remoteDescription !== null) await this.connection.addIceCandidate(data.candidate)
      } else if (data.type === 'camera') {
        this.seen = { picture: data.on === true ? this.picture : null, screen: data.on === true && data.screen === true }
        this.options.onPicture(this.seen.picture, this.seen.screen)
      }
      else if (data.type === 'offer') await this.answer(data.sdp)
      else if (data.type === 'answer') {
        await this.connection.setRemoteDescription({ type: 'answer', sdp: withShortFrames(data.sdp) })
        // Сборка до 0.6.0 место под видео принимает, но своего не предлагает и чужое не показывает
        const place = this.videoPlace()
        await this.agreed(place !== null && place.currentDirection === 'sendrecv' ? place.sender : null)
      }
      // Остальное — от сборки новее нашей: разговору это не мешает
    })
  }

  // Другой микрофон в том же разговоре. Договариваться с собеседником заново не нужно, он слышит без перерыва
  async setMicrophone(track: MediaStreamTrack) {
    if (!this.closed) await this.audio.replaceTrack(track).catch(() => {})
  }

  // Своя картинка: с камеры, показ экрана (screen) или ничего (null). Сменить можно в любой миг: встанет последнее
  setVideo(track: MediaStreamTrack | null, screen = false) {
    this.shown = { track, screen: track !== null && screen }
    return this.show()
  }

  // Что собеседник показывает сейчас: тому, кто перенимает соединение, о прежнем никто не скажет
  get remote() {
    return this.seen
  }

  // Другие пределы скорости картинки
  limit(rates: VideoRates) {
    this.rates = rates
    const { video } = this
    if (video !== null && !this.closed) void limitRate(video, this.shown.screen ? rates.screen : rates.camera)
  }

  close() {
    this.closed = true
    window.clearInterval(this.fitting)
    this.connection.close()
    this.speaker.srcObject = null
  }

  private async answer(sdp: string) {
    await this.connection.setRemoteDescription({ type: 'offer', sdp: withShortFrames(sdp) })
    const place = this.videoPlace()
    if (place !== null) {
      place.direction = 'sendrecv'
      place.sender.setStreams(this.mic)
      preferH264(place)
    }
    await this.connection.setLocalDescription()
    this.describe()
    await this.agreed(place === null ? null : place.sender)
  }

  // Окна договорились. Камера, включённая раньше, показывает себя только теперь: сборке, которая видео
  // не умеет, его и не шлём
  private async agreed(video: RTCRtpSender | null) {
    this.video = video
    this.options.onVideo(video !== null)
    if (video !== null && this.shown.track === null) await limitRate(video, this.rates.camera)
    if (this.shown.track !== null) await this.show()
  }

  // Поставить на место видео то, что сейчас нужно. Смены идут по очереди, и каждая берёт последнее желание:
  // камеру выключили и сразу включили показ экрана — собеседник увидит экран, а не пустоту
  private show() {
    this.showing = this.showing.then(async () => {
      const { video } = this
      if (video === null || this.closed) return
      const { track, screen } = this.shown
      if (video.track === track && this.sentScreen === screen) return
      window.clearInterval(this.fitting)
      // Экран начинается с маленькой картинки, камера всегда в своём размере
      await scale(video, screen ? SCREEN_STEPS.length - 1 : null, track)
      await video.replaceTrack(track).catch(() => {})
      await limitRate(video, screen ? this.rates.screen : this.rates.camera)
      if (screen) this.fitScreen(video, track!)
      this.sentScreen = screen
      if (!this.closed) this.options.onSignal({ type: 'camera', on: track !== null, ...(screen ? { screen: true } : {}) })
    })
    return this.showing
  }

  // Раз в секунду сверяет ширину экрана с тем, сколько, по оценке браузера, канал пропускает наверх
  private fitScreen(video: RTCRtpSender, track: MediaStreamTrack) {
    const last = SCREEN_STEPS.length - 1
    let step = last
    this.roomy = 0
    const timer = window.setInterval(async () => {
      if (this.closed || video.track !== track) return window.clearInterval(timer)
      const room = await this.uplink()
      // Оценки на этот миг нет: ступень не меняем
      if (room > 0) {
        if (room < SCREEN_STEPS[step].rate * SCREEN_SHRINK) {
          this.roomy = 0
          while (step < last && room < SCREEN_STEPS[step].rate * SCREEN_SHRINK) step++
        } else if (step > 0 && room >= SCREEN_STEPS[step - 1].rate) {
          if (++this.roomy >= SCREEN_GROW_AFTER) {
            this.roomy = 0
            step--
          }
        } else this.roomy = 0
      }
      // Сверяем и при той же ступени: размер снимка меняется сам — окно растянули или Chromium снимает мельче
      if (video.track === track) await scale(video, step, track)
    }, 1000)
    this.fitting = timer
  }

  // Сколько бит в секунду, по оценке браузера, канал пропускает от нас. 0 — оценки ещё нет
  private async uplink() {
    const stats = await this.connection.getStats().catch(() => null)
    if (stats === null) return 0
    for (const item of stats.values()) if (item.type === 'candidate-pair' && item.nominated && item.availableOutgoingBitrate) return item.availableOutgoingBitrate as number
    return 0
  }

  private videoPlace() {
    return this.connection.getTransceivers().find(({ receiver }) => receiver.track.kind === 'video') ?? null
  }

  private describe() {
    const { type, sdp } = this.connection.localDescription!
    this.options.onSignal({ type: type as 'offer' | 'answer', sdp: withShortFrames(sdp) })
  }

  private run(step: () => Promise<void>) {
    this.queue = this.queue.then(step).catch((err) => {
      if (this.closed) return
      console.warn('звонок: ' + (err as Error).message)
      this.options.onState('failed')
    })
  }
}
