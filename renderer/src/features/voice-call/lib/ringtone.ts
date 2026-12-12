// Звонок и гудки. Звук считается здесь же, файлов нет
export type Ringtone = 'incoming' | 'outgoing'

// Ноты: частота в герцах, начало и длительность в секундах. Весь рисунок повторяется через period секунд
const TUNES: Record<Ringtone, { period: number; volume: number; notes: [number, number, number][] }> = {
  // Гудок, как в телефонной сети: секунда звука, четыре тишины
  outgoing: { period: 5, volume: 0.08, notes: [[425, 0, 1]] },
  // Входящий: короткая мелодия дважды и пауза
  incoming: {
    period: 3.2,
    volume: 0.16,
    notes: [
      [659, 0, 0.16],
      [784, 0.18, 0.16],
      [988, 0.36, 0.34],
      [659, 0.9, 0.16],
      [784, 1.08, 0.16],
      [988, 1.26, 0.34]
    ]
  }
}

// Начало и конец ноты сглажены, иначе слышен щелчок
const FADE = 0.02

// Включает мелодию по кругу. Возвращает функцию, которая её выключает.
// Круг посчитан заранее и повторяется звуковой картой: таймеры свёрнутого окна браузер замедляет
export function playRingtone(kind: Ringtone): () => void {
  const { period, volume, notes } = TUNES[kind]
  const context = new AudioContext()
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.round(period * rate), rate)
  const samples = buffer.getChannelData(0)
  for (const [frequency, start, length] of notes) {
    const from = Math.round(start * rate)
    const count = Math.round(length * rate)
    for (let i = 0; i < count; i++) {
      const at = i / rate
      const edge = Math.min(1, at / FADE, (length - at) / FADE)
      samples[from + i] += Math.sin(2 * Math.PI * frequency * at) * edge * volume
    }
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(context.destination)
  source.start()
  return () => {
    context.close().catch(() => {})
  }
}
