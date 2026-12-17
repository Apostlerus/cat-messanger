import { DEFAULT_TUNE, DEFAULT_VOLUME, SILENT, tuneOf, type SoundKind } from './tunes'

// Какой звук и с какой громкостью человек выбрал для каждого случая. Выбор запоминается на этом устройстве,
// в хранилище страницы, как тема; в ядро и на другие устройства он не попадает
export interface SoundChoice {
  // Номер звука из набора или SILENT
  tune: string
  // От 0 до 1
  volume: number
}

const KEY = 'kot.sound.'

export function soundChoice(kind: SoundKind): SoundChoice {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + kind) ?? 'null') as Partial<SoundChoice> | null
    const tune = raw !== null && typeof raw.tune === 'string' && (raw.tune === SILENT || tuneOf(kind, raw.tune) !== null) ? raw.tune : DEFAULT_TUNE[kind]
    const volume = raw !== null && typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : DEFAULT_VOLUME
    return { tune, volume }
  } catch {
    return { tune: DEFAULT_TUNE[kind], volume: DEFAULT_VOLUME }
  }
}

export function saveSoundChoice(kind: SoundKind, choice: SoundChoice) {
  try {
    localStorage.setItem(KEY + kind, JSON.stringify(choice))
  } catch {
    // Хранилище недоступно: выбор продержится до закрытия окна
  }
}

// Сколько звуков сыграно и какой последний: по этим отметкам у корня страницы самопроверка видит, что звук был.
// Колонки в самопроверке выключены, на слух ей не проверить
function mark(kind: SoundKind, tune: string) {
  const root = document.documentElement
  root.dataset.soundCount = String(Number(root.dataset.soundCount ?? '0') + 1)
  root.dataset.soundLast = kind + ':' + tune
}

// Включает звук. Возвращает функцию, которая его выключает. Повторяющийся звук (звонок, гудки) идёт по кругу,
// пока его не выключат: круг посчитан заранее и повторяется звуковой картой, таймеры свёрнутого окна браузер замедляет.
// choice — послушать не то, что выбрано, а это
export function playSound(kind: SoundKind, choice: SoundChoice = soundChoice(kind)): () => void {
  const tune = choice.tune === SILENT ? null : tuneOf(kind, choice.tune)
  if (tune === null || choice.volume <= 0) return () => {}
  mark(kind, tune.id)
  const context = new AudioContext()
  const samples = tune.render(context.sampleRate)
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.getChannelData(0).set(samples)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = tune.period !== null
  // Ползунок громкости идёт по слуху: середина звучит вдвое тише полной, а не на шесть децибел
  const gain = context.createGain()
  gain.gain.value = choice.volume * choice.volume
  source.connect(gain).connect(context.destination)
  source.start()
  let closed = false
  const stop = () => {
    if (closed) return
    closed = true
    context.close().catch(() => {})
  }
  // Звук на один раз закрывает себя сам
  if (tune.period === null) source.onended = stop
  return stop
}
