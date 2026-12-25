// Новогоднее оформление: идёт ли оно и что в нём включено. Одно и то же для окна и для телефона.
//
// Каждый год с 23 декабря 00:00 до 10 января 00:00 по часам устройства: 10-го утром Kot уже обычный. Выключатели
// запоминаются на этом устройстве, как и тема; в ядро и на другие устройства они не попадают
import { HOUR, isOn, remember } from './store'

const LOOK = 'kot.newyear'
const SNOW = 'kot.newyear.snow'

// Первый праздничный день в декабре и первый обычный в январе
const FROM = 23
const TILL = 10

export interface NewYear {
  // Праздничные дни: только в это время выключатели видны в настройках
  season: boolean
  // Новый год уже наступил
  come: boolean
  // Показывать ли оформление: дни праздничные, и человек его не выключал
  look: boolean
  // Идёт ли в нём снег
  snow: boolean
}

function read(): NewYear {
  const now = new Date()
  // Месяцы у Date с нуля: 11 — декабрь
  const come = now.getMonth() === 0 && now.getDate() < TILL
  const season = come || (now.getMonth() === 11 && now.getDate() >= FROM)
  return { season, come, look: season && isOn(LOOK), snow: isOn(SNOW) }
}

let state = read()
const listeners = new Set<() => void>()

export const newYear = () => state

export function watchNewYear(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

// Ещё раз посмотреть на часы и на выключатели
export function checkNewYear() {
  const next = read()
  if (next.season === state.season && next.come === state.come && next.look === state.look && next.snow === state.snow) return
  state = next
  for (const listener of [...listeners]) listener()
}

export function saveNewYear(what: 'look' | 'snow', on: boolean) {
  remember(what === 'look' ? LOOK : SNOW, on ? 'on' : 'off')
  checkNewYear()
}

// Следить за часами. Меняется всё в полночь, но часы могут перевести, а устройство — проспать её, поэтому Kot
// заглядывает в них не реже раза в час
export function followNewYear() {
  checkNewYear()
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  setTimeout(followNewYear, Math.min(midnight.getTime() - now.getTime(), HOUR))
}
