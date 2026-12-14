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

async function limitRate(video: RTCRtpSender) {
  const parameters = video.getParameters()
  for (const encoding of parameters.encodings) encoding.maxBitrate = VIDEO_RATE
  // Откажет — видео будет мельче, а разговору это не мешает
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
  // Картинка собеседника; null — его камера выключена
  onPicture: (stream: MediaStream | null) => void
  // Пришёл голос собеседника. В колонки он уже идёт, здесь — для того, кто сводит голоса
  onVoice: (stream: MediaStream) => void
}

// Звук и видео одного разговора: свой микрофон и своя камера собеседнику, его голос — в колонки, его картинка —
// на экран. Идёт напрямую между устройствами (WebRTC) и шифруется. Отпечатки ключей этого шифра стоят в offer
// и answer, а те доходят по соединению, на котором собеседник доказал, кто он (core/calls.js).
//
// Место под видео есть в разговоре с самого начала, даже если обе камеры выключены. Поэтому камеру включают
// и выключают без новых переговоров, и звук при этом не прерывается. О своей камере окно сообщает собеседнику
// словами: по самому видео выключенную камеру не отличить от пропавшей связи
export class MediaLine {
  private readonly connection = new RTCPeerConnection({ iceServers: ICE_SERVERS })
  private readonly speaker = new Audio()
  private readonly audio: RTCRtpSender
  // Голос собеседника, как он пришёл; null — ещё не пришёл
  voice: MediaStream | null = null
  // Место под видео; null — ещё не договорились или собеседник видео не умеет
  private video: RTCRtpSender | null = null
  private picture: MediaStream | null = null
  // Сообщения собеседника разбираются строго по очереди: адрес нельзя принять раньше описания
  private queue: Promise<void> = Promise.resolve()
  private closed = false

  constructor(
    private readonly mic: MediaStream,
    private camera: MediaStreamTrack | null,
    private options: LineOptions
  ) {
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
      } else if (data.type === 'camera') this.options.onPicture(data.on === true ? this.picture : null)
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

  // Камера включена, выключена (null) или теперь другая
  async setCamera(track: MediaStreamTrack | null) {
    this.camera = track
    if (this.video === null || this.closed) return
    await this.video.replaceTrack(track).catch(() => {})
    if (!this.closed) this.options.onSignal({ type: 'camera', on: this.camera !== null })
  }

  close() {
    this.closed = true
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
    if (video !== null) await limitRate(video)
    if (this.camera !== null) await this.setCamera(this.camera)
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
