// Звуки Kot. Файлов нет: каждый звук считается здесь же, отсчёт за отсчётом, как нынешний звонок.
// Расчёт не зависит от браузера, поэтому те же звуки можно посчитать и вне окна: телефону их пишет файлами
// scripts/phonesounds.js

import { t } from '@/shared/lang'

// Для чего звук: новое сообщение, входящий звонок, входящий видеозвонок, гудки, пока ждём ответа
export type SoundKind = 'message' | 'call' | 'video' | 'outgoing'

export interface Tune {
  id: string
  title: string
  // Через сколько секунд звук повторяется. null — звучит один раз
  period: number | null
  // Сколько секунд он звучит: повторяющийся — один круг
  length: number
  // Отсчёты от -1 до 1 при частоте rate. Громкость человека к ним ещё не применена
  render: (rate: number) => Float32Array
}

// Звуки посчитаны с разной силой: каждый приводится к своей наибольшей высоте (level), подобранной на слух.
// Ровные гудки тише звонких: на одной высоте они звучат громче
function leveled(level: number, render: (rate: number) => Float32Array) {
  return (rate: number) => {
    const out = render(rate)
    let peak = 0
    for (const sample of out) peak = Math.max(peak, Math.abs(sample))
    if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= level / peak
    return out
  }
}

// Нет звука — молчим
export const SILENT = 'none'

// ---------------------------------------------------------------- из чего собраны звуки

const TAU = 2 * Math.PI

// Начало и конец сглажены, иначе слышен щелчок
const FADE = 0.01

function buffer(rate: number, seconds: number) {
  return new Float32Array(Math.round(seconds * rate))
}

// Нота с затуханием: основной тон и обертоны. partials — [во сколько раз выше, громкость, во сколько раз быстрее гаснет]
function bell(
  out: Float32Array,
  rate: number,
  at: number,
  frequency: number,
  length: number,
  volume: number,
  partials: [number, number, number][],
  decay: number
) {
  const from = Math.round(at * rate)
  const count = Math.min(Math.round(length * rate), out.length - from)
  for (let i = 0; i < count; i++) {
    const t = i / rate
    const edge = Math.min(1, t / 0.004, (length - t) / FADE)
    let sample = 0
    for (const [ratio, gain, speed] of partials) sample += Math.sin(TAU * frequency * ratio * t) * gain * Math.exp(-t * decay * speed)
    out[from + i] += sample * edge * volume
  }
}

// Ровный тон без затухания: гудок
function tone(out: Float32Array, rate: number, at: number, frequencies: number[], length: number, volume: number) {
  const from = Math.round(at * rate)
  const count = Math.min(Math.round(length * rate), out.length - from)
  for (let i = 0; i < count; i++) {
    const t = i / rate
    const edge = Math.min(1, t / FADE, (length - t) / FADE)
    let sample = 0
    for (const frequency of frequencies) sample += Math.sin(TAU * frequency * t)
    out[from + i] += (sample / frequencies.length) * edge * volume
  }
}

// Тон, частота которого плавно идёт от from до to: «буль», «пиу»
function glide(out: Float32Array, rate: number, at: number, from: number, to: number, length: number, volume: number) {
  const start = Math.round(at * rate)
  const count = Math.min(Math.round(length * rate), out.length - start)
  let phase = 0
  for (let i = 0; i < count; i++) {
    const t = i / rate
    const k = t / length
    // По кривой: быстро в начале, медленнее к концу
    const frequency = from + (to - from) * (1 - (1 - k) * (1 - k))
    phase += (TAU * frequency) / rate
    const edge = Math.min(1, t / 0.003, (length - t) / 0.02)
    out[start + i] += Math.sin(phase) * edge * Math.exp(-t * 6) * volume
  }
}

// Колокол: обертоны не кратные, высокие гаснут быстрее
const BELL: [number, number, number][] = [
  [1, 1, 1],
  [2.76, 0.4, 1.8],
  [5.4, 0.2, 3],
  [8.93, 0.08, 4.5]
]
// Маримба: деревянный брусок, четвёртый обертон гаснет очень быстро
const MARIMBA: [number, number, number][] = [
  [1, 1, 1],
  [3.93, 0.35, 5],
  [9.2, 0.1, 9]
]

// ---------------------------------------------------------------- мяу

// Кошачье «мяу»: голосовые связки дают тон с обертонами, рот выделяет из них полосы (форманты).
// Звук собран из обертонов основного тона, громкость каждого — по тому, насколько он попадает в форманты.
// Высота тона сначала растёт, потом падает; рот открывается («и-а») и закрывается («у»)
const MEOW = 0.77
function meow(rate: number): Float32Array {
  const length = 0.72
  const out = buffer(rate, MEOW)
  const count = Math.round(length * rate)
  // Точки пути: доля длительности, высота тона, первые три форманты
  const path = [
    [0, 560, 420, 1900, 3000],
    [0.12, 640, 650, 1750, 2900],
    [0.35, 760, 1000, 1550, 2800],
    [0.6, 680, 850, 1300, 2700],
    [0.85, 520, 500, 950, 2500],
    [1, 440, 380, 800, 2400]
  ]
  const at = (k: number, column: number) => {
    for (let j = 1; j < path.length; j++) {
      if (k <= path[j][0]) {
        const [k0, k1] = [path[j - 1][0], path[j][0]]
        const w = (k - k0) / (k1 - k0)
        // Плавно, без изломов
        const smooth = w * w * (3 - 2 * w)
        return path[j - 1][column] + (path[j][column] - path[j - 1][column]) * smooth
      }
    }
    return path[path.length - 1][column]
  }
  const widths = [110, 150, 220]
  const resonance = (frequency: number, centre: number, width: number) => 1 / (1 + ((frequency - centre) / width) ** 2)
  // Немного дрожи и шума дыхания: ровный тон звучит как свисток
  let seed = 7
  const noise = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  }
  const harmonics = 14
  const phases = new Float64Array(harmonics + 1)
  let breath = 0
  for (let i = 0; i < count; i++) {
    const t = i / rate
    const k = t / length
    const pitch = at(k, 1) * (1 + 0.012 * Math.sin(TAU * 6 * t))
    const formants = [at(k, 2), at(k, 3), at(k, 4)]
    let sample = 0
    for (let h = 1; h <= harmonics; h++) {
      const frequency = pitch * h
      if (frequency > rate / 2 - 500) break
      phases[h] += (TAU * frequency) / rate
      let gain = 0
      for (let f = 0; f < 3; f++) gain += resonance(frequency, formants[f], widths[f]) * [1, 0.7, 0.3][f]
      sample += Math.sin(phases[h]) * gain * (1 / Math.sqrt(h))
    }
    // Шум дыхания пропускаем через сглаживание, чтобы он не шипел
    breath = breath * 0.85 + noise() * 0.15
    const envelope = Math.min(1, t / 0.06) * Math.min(1, (length - t) / 0.18)
    out[i] = (sample * 0.32 + breath * 0.08) * envelope
  }
  return out
}

// ---------------------------------------------------------------- мурлыканье

// Мурлыканье: глухой шум, который вздрагивает около 25 раз в секунду, на вдохе тише, чем на выдохе
function purr(rate: number): Float32Array {
  const length = 3
  const out = buffer(rate, length)
  let seed = 11
  const noise = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  }
  // Двойное сглаживание оставляет от шума низкий гул
  let low1 = 0
  let low2 = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    low1 += (noise() - low1) * 0.06
    low2 += (low1 - low2) * 0.06
    // Выдох и вдох по полторы секунды
    const breath = t < 1.5 ? 1 : 0.6
    const flutter = 0.5 + 0.5 * Math.sin(TAU * 25 * t)
    const edge = Math.min(1, t / 0.1, Math.abs(t - 1.5) / 0.08 + 0.3, (length - t) / 0.1)
    out[i] = (low2 * 9 * flutter ** 2 + Math.sin(TAU * 50 * t) * 0.04 * flutter) * breath * edge
  }
  return out
}

// ---------------------------------------------------------------- набор

const once = (id: string, title: string, level: number, length: number, draw: (out: Float32Array, rate: number) => void): Tune => ({
  id,
  title,
  period: null,
  length,
  render: leveled(level, (rate) => {
    const out = buffer(rate, length)
    draw(out, rate)
    return out
  })
})

const loop = (id: string, title: string, level: number, period: number, draw: (out: Float32Array, rate: number) => void): Tune => ({
  id,
  title,
  period,
  length: period,
  render: leveled(level, (rate) => {
    const out = buffer(rate, period)
    draw(out, rate)
    return out
  })
})

const MESSAGE: Tune[] = [
  once('chime', t('Колокольчик'), 0.3, 0.9, (out, rate) => {
    bell(out, rate, 0, 1319, 0.8, 0.22, BELL, 5)
    bell(out, rate, 0.11, 1976, 0.7, 0.16, BELL, 6)
  }),
  once('drop', t('Капля'), 0.3, 0.35, (out, rate) => glide(out, rate, 0, 700, 1500, 0.3, 0.32)),
  once('bubble', t('Пузырьки'), 0.3, 0.45, (out, rate) => {
    glide(out, rate, 0, 500, 1000, 0.12, 0.26)
    glide(out, rate, 0.13, 650, 1300, 0.14, 0.26)
  }),
  once('knock', t('Тук-тук'), 0.3, 0.45, (out, rate) => {
    bell(out, rate, 0, 784, 0.2, 0.3, MARIMBA, 18)
    bell(out, rate, 0.16, 1047, 0.25, 0.3, MARIMBA, 16)
  }),
  { id: 'meow', title: t('Мяу'), period: null, length: MEOW, render: leveled(0.35, meow) }
]

// Звонок и видеозвонок выбирают из одного набора; по умолчанию у них разные мелодии
const RINGS: Tune[] = [
  loop('melody', t('Мелодия'), 0.16, 3.2, (out, rate) => {
    // Прежний звонок Kot: короткая мелодия дважды и пауза
    for (const [frequency, at, length] of [
      [659, 0, 0.16],
      [784, 0.18, 0.16],
      [988, 0.36, 0.34],
      [659, 0.9, 0.16],
      [784, 1.08, 0.16],
      [988, 1.26, 0.34]
    ]) {
      tone(out, rate, at, [frequency], length, 0.16)
    }
  }),
  loop('bells', t('Колокольчики'), 0.26, 3, (out, rate) => {
    const notes = [1568, 1976, 2349, 3136]
    for (let round = 0; round < 2; round++) notes.forEach((frequency, i) => bell(out, rate, round * 0.8 + i * 0.12, frequency, 0.9, 0.14, BELL, 4))
  }),
  loop('marimba', t('Маримба'), 0.28, 3.2, (out, rate) => {
    const notes: [number, number][] = [
      [523, 0],
      [659, 0.15],
      [784, 0.3],
      [1047, 0.45],
      [784, 0.75],
      [1047, 0.9]
    ]
    for (const [frequency, at] of notes) bell(out, rate, at, frequency, 0.6, 0.3, MARIMBA, 7)
  }),
  loop('phone', t('Телефон'), 0.12, 4, (out, rate) => {
    // Старый телефонный звонок: два тона быстро сменяют друг друга, дважды
    for (const at of [0, 0.6]) {
      for (let i = 0; i < 20; i++) tone(out, rate, at + i * 0.02, [i % 2 === 0 ? 1100 : 1350], 0.02, 0.12)
    }
  }),
  loop('purr', t('Мурлыканье'), 0.5, 3, (out, rate) => out.set(purr(rate)))
]

const OUTGOING: Tune[] = [
  // Гудок, как в телефонной сети: секунда звука, четыре тишины
  loop('beep', t('Гудки'), 0.08, 5, (out, rate) => tone(out, rate, 0, [425], 1, 0.08)),
  loop('soft', t('Мягкие гудки'), 0.07, 6, (out, rate) => tone(out, rate, 0, [440, 480], 2, 0.07)),
  loop('drops', t('Капли'), 0.12, 3, (out, rate) => {
    glide(out, rate, 0, 600, 1000, 0.25, 0.12)
    glide(out, rate, 1.2, 600, 1000, 0.25, 0.12)
  })
]

export const TUNES: Record<SoundKind, Tune[]> = { message: MESSAGE, call: RINGS, video: RINGS, outgoing: OUTGOING }

// Что звучит, пока человек не выбрал сам
export const DEFAULT_TUNE: Record<SoundKind, string> = { message: 'chime', call: 'melody', video: 'bells', outgoing: 'beep' }

// Громкость, пока человек не выбрал сам: от 0 до 1
export const DEFAULT_VOLUME = 0.8

export const KIND_TITLES: Record<SoundKind, string> = {
  message: t('Новое сообщение'),
  call: t('Звонок'),
  video: t('Видеозвонок'),
  outgoing: t('Гудки, пока ждёте ответа')
}

export const tuneOf = (kind: SoundKind, id: string): Tune | null => TUNES[kind].find((tune) => tune.id === id) ?? null
