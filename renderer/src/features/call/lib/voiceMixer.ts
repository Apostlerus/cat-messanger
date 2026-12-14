// Как часто смотреть, кто говорит
const STEP = 100
// Громче этого — человек говорит. Шум комнаты браузер убирает сам, тихая речь остаётся выше
const SPEECH = 0.01 // −40 дБ
// Столько держится отметка «говорит» после последнего громкого звука: иначе она мигала бы между словами
const PAUSE = 500

interface Voice {
  source: MediaStreamAudioSourceNode
  ear: AnalyserNode
  heardAt: number
}

// Номер организатора, он же свой
const OWN = 0

// Сводит голоса группового звонка у организатора: каждому участнику — общий звук без его собственного голоса,
// иначе он слышал бы себя с опозданием. Заодно смотрит, кто говорит.
//
// Голоса участников должны где-нибудь проигрываться, иначе Chromium отдаёт сюда тишину. Их и так проигрывает
// MediaLine: организатор слышит каждого напрямую, а не через это сведение.
// Звуковой выход у сведения обычный, хотя само оно ничего не играет: с выходом «в никуда» Chromium
// отсчитывает время неровно, и в опыте задержка у участников прыгала от 150 до 660 мс (docs/decisions.md)
export class VoiceMixer {
  private readonly context = new AudioContext({ latencyHint: 'interactive' })
  private readonly voices = new Map<number, Voice>()
  private readonly outs = new Map<number, MediaStreamAudioDestinationNode>()
  private readonly samples: Float32Array<ArrayBuffer>
  private readonly timer: number
  private told = ''

  // onSpeaking — номера тех, кто сейчас говорит, когда они меняются
  constructor(
    mic: MediaStream,
    private readonly onSpeaking: (speaking: number[]) => void
  ) {
    this.setVoice(OWN, mic)
    this.samples = new Float32Array(this.voices.get(OWN)!.ear.fftSize)
    this.timer = window.setInterval(() => this.listen(), STEP)
  }

  // Что слать участнику n
  out(n: number): MediaStream {
    const ready = this.outs.get(n)
    if (ready !== undefined) return ready.stream
    const out = new MediaStreamAudioDestinationNode(this.context, { channelCount: 1 })
    this.outs.set(n, out)
    for (const [from, { source }] of this.voices) if (from !== n) source.connect(out)
    return out.stream
  }

  // Другой микрофон у организатора
  setMicrophone(mic: MediaStream) {
    this.setVoice(OWN, mic)
  }

  // Пришёл голос участника n
  setVoice(n: number, stream: MediaStream) {
    this.silence(n)
    const source = this.context.createMediaStreamSource(stream)
    const ear = this.context.createAnalyser()
    source.connect(ear)
    for (const [to, out] of this.outs) if (to !== n) source.connect(out)
    this.voices.set(n, { source, ear, heardAt: 0 })
  }

  // Участник n ушёл
  remove(n: number) {
    this.silence(n)
    const out = this.outs.get(n)
    if (out === undefined) return
    this.outs.delete(n)
    for (const { source } of this.voices.values()) source.disconnect(out)
  }

  close() {
    window.clearInterval(this.timer)
    this.context.close().catch(() => {})
  }

  private silence(n: number) {
    const voice = this.voices.get(n)
    if (voice === undefined) return
    voice.source.disconnect()
    this.voices.delete(n)
  }

  private listen() {
    const now = Date.now()
    const speaking: number[] = []
    for (const [n, voice] of this.voices) {
      voice.ear.getFloatTimeDomainData(this.samples)
      if (this.samples.some((sample) => Math.abs(sample) > SPEECH)) voice.heardAt = now
      if (now - voice.heardAt < PAUSE) speaking.push(n)
    }
    const text = speaking.sort().join(' ')
    if (text === this.told) return
    this.told = text
    this.onSpeaking(speaking)
  }
}
