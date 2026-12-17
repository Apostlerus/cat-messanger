// Полоска громкости голосового: запись делится на доли, у каждой — громкость от 0 до 31 относительно самой громкой.
// Её считает отправитель: получатель видит полоску сразу, ещё до того, как запись скачается
const MAX_BARS = 100
const MIN_BARS = 24

export async function waveOf(bytes: ArrayBuffer, duration: number): Promise<number[]> {
  const bars = Math.max(MIN_BARS, Math.min(MAX_BARS, Math.round(duration / 150)))
  const context = new AudioContext()
  try {
    const audio = await context.decodeAudioData(bytes.slice(0))
    const data = audio.getChannelData(0)
    const step = Math.max(1, Math.floor(data.length / bars))
    const levels: number[] = []
    for (let bar = 0; bar < bars; bar++) {
      let sum = 0
      const from = bar * step
      const to = Math.min(data.length, from + step)
      for (let i = from; i < to; i++) sum += data[i] * data[i]
      levels.push(Math.sqrt(sum / Math.max(1, to - from)))
    }
    const loudest = Math.max(...levels, 1e-6)
    return levels.map((level) => Math.round((level / loudest) * 31))
  } catch {
    // Запись не разобралась: полоска будет ровной, само голосовое от этого не страдает
    return []
  } finally {
    void context.close()
  }
}
