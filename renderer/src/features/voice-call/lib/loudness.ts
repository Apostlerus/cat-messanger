// Как часто смотреть на звук
const STEP = 100
// Столько времени ровный ноль — и микрофон считается молчащим. В живом микрофоне всегда есть хотя бы слабый шум:
// в самой тихой комнате около −86 дБ. Ровно ноль даёт только отключённый, например кнопкой на гарнитуре
const SILENCE_TIME = 3000
// Что показывать на шкале, в децибелах: ниже — пусто, выше — полная
const QUIET = -60
const LOUD = -10

// Следит за громкостью микрофона, пока он включён
export class Loudness {
  // Громкость сейчас, от 0 до 1
  value = 0
  // Звук выводить некуда и незачем: этому замеру звуковая карта не нужна
  private readonly context = new AudioContext({ sinkId: { type: 'none' } } as AudioContextOptions)
  private readonly timer: number
  private heardAt = Date.now()
  private silent = false

  // onSilent — микрофон замолчал совсем или ожил
  constructor(
    stream: MediaStream,
    private readonly onSilent: (silent: boolean) => void
  ) {
    const ear = this.context.createAnalyser()
    this.context.createMediaStreamSource(stream).connect(ear)
    const samples = new Float32Array(ear.fftSize)
    this.timer = window.setInterval(() => {
      ear.getFloatTimeDomainData(samples)
      let peak = 0
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
      const level = (20 * Math.log10(peak) - QUIET) / (LOUD - QUIET)
      this.value = Math.min(1, Math.max(0, level))
      // Микрофон выключил сам человек, или замер ещё не пошёл: ноль ничего не значит
      const trusted = this.context.state === 'running' && stream.getAudioTracks().every((track) => track.enabled)
      if (peak > 0 || !trusted) this.heardAt = Date.now()
      this.report(Date.now() - this.heardAt >= SILENCE_TIME)
    }, STEP)
  }

  stop() {
    window.clearInterval(this.timer)
    this.context.close().catch(() => {})
  }

  private report(silent: boolean) {
    if (silent === this.silent) return
    this.silent = silent
    this.onSilent(silent)
  }
}
