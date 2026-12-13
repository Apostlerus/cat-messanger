import { type CallSignal } from '@/entities/call'

// Через эти серверы устройство узнаёт свой внешний адрес, чтобы собеседник мог слать звук прямо ему.
// Они видят адрес и то, что программа его спросила; ни собеседника, ни звука через них не проходит.
// Сервера, который пересылал бы звук (TURN), нет: если прямого пути нет, звонок не состоится
const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]

// Просьба к собеседнику: слать звук кусками по 10 мс, а не по 20, как Chromium делает сам. Кусок нельзя отправить,
// пока он не набрался, и запас на приёме тоже считается кусками, поэтому короткие доходят раньше примерно на 15 мс.
// Плата — вдвое больше пакетов, а в каждом свой заголовок. Короче 10 мс Opus в WebRTC не умеет
const SHORT_FRAMES = 'a=ptime:10\r\n'

interface Options {
  // Сообщение, которое надо передать окну собеседника
  onSignal: (data: CallSignal) => void
  // talking — звук идёт; lost — пропал, браузер ищет путь заново; failed — путь не найден
  onState: (state: 'talking' | 'lost' | 'failed') => void
}

// Звук одного разговора: свой микрофон собеседнику, его голос — в колонки.
// Идёт напрямую между устройствами (WebRTC) и шифруется. Отпечатки ключей этого шифра стоят в offer и answer,
// а те доходят по соединению, на котором собеседник доказал, кто он (core/calls.js)
export class AudioLine {
  private readonly connection = new RTCPeerConnection({ iceServers: ICE_SERVERS })
  private readonly speaker = new Audio()
  // Сообщения собеседника разбираются строго по очереди: адрес нельзя принять раньше описания
  private queue: Promise<void> = Promise.resolve()
  private closed = false

  constructor(
    mic: MediaStream,
    private readonly options: Options
  ) {
    const { connection, speaker } = this
    for (const track of mic.getAudioTracks()) connection.addTrack(track, mic)
    connection.onicecandidate = ({ candidate }) => {
      if (candidate !== null) options.onSignal({ type: 'ice', candidate: candidate.toJSON() })
    }
    connection.ontrack = ({ track }) => {
      if (track.kind !== 'audio') return
      speaker.srcObject = new MediaStream([track])
      speaker.play().catch(() => {})
    }
    connection.onconnectionstatechange = () => {
      if (this.closed) return
      const state = connection.connectionState
      if (state === 'connected') options.onState('talking')
      else if (state === 'disconnected') options.onState('lost')
      else if (state === 'failed') options.onState('failed')
    }
  }

  // Начать договариваться о пути. Это делает тот, кто звонил
  offer() {
    this.run(async () => {
      await this.connection.setLocalDescription()
      this.describe()
    })
  }

  // Сообщение окна собеседника
  take(data: CallSignal) {
    this.run(async () => {
      if (data.type === 'ice') {
        await this.connection.addIceCandidate(data.candidate)
        return
      }
      await this.connection.setRemoteDescription({ type: data.type, sdp: data.sdp })
      if (data.type !== 'offer') return
      await this.connection.setLocalDescription()
      this.describe()
    })
  }

  // Другой микрофон в том же разговоре. Договариваться с собеседником заново не нужно, он слышит без перерыва
  async replace(track: MediaStreamTrack) {
    if (this.closed) return
    for (const sender of this.connection.getSenders()) await sender.replaceTrack(track).catch(() => {})
  }

  close() {
    this.closed = true
    this.connection.close()
    this.speaker.srcObject = null
  }

  private describe() {
    const { type, sdp } = this.connection.localDescription!
    // Раздел в описании один, звуковой, поэтому строка в конце относится к нему
    this.options.onSignal({ type: type as 'offer' | 'answer', sdp: sdp + SHORT_FRAMES })
  }

  private run(step: () => Promise<void>) {
    this.queue = this.queue.then(step).catch((err) => {
      if (this.closed) return
      console.warn('звонок: ' + (err as Error).message)
      this.options.onState('failed')
    })
  }
}
