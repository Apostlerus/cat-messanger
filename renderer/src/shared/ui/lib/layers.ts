import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

// Открытые окна, панели и меню по порядку: последнее — верхнее, и клавиатура принадлежит ему.
//   Esc    закрывает только его: окно поверх окна (например, «Сканировать QR» поверх «Нового чата») не закрывает оба
//   Tab    ходит по кругу внутри него и не уводит к кнопкам, которые оно закрыло
//   фокус  при открытии переходит в него, а при закрытии возвращается туда, где был
interface Layer {
  box: HTMLElement
  // Куда вернуть фокус: первое, что ещё на месте. Окно открыли из меню — меню к его закрытию уже нет, и фокус идёт
  // туда, где он был до меню
  from: HTMLElement[]
}

const open: Layer[] = []
const upper = (): Layer | undefined => open[open.length - 1]

// Поле, которое умеет поставить курсор на прежнее место само (EmojiField), отменяет это событие и ставит его
export const REFOCUS = 'kot-refocus'

const FIELDS = 'input, textarea, [contenteditable="true"]'
const STOPS = 'a[href], button, select, summary, [tabindex], ' + FIELDS
const ready = (el: HTMLElement) => el.isConnected && !el.matches(':disabled') && el.checkVisibility({ visibilityProperty: true })
const stopsIn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(STOPS)].filter((el) => el.tabIndex >= 0 && ready(el))

// Последней нажимали клавишу, а не мышь: тогда у фокуса, который переставили мы сами, видна рамка
let keys = false
// Где фокус был последним, и который это по счёту элемент в своём слое. Нажатие мышью мимо кнопок и полей снимает
// фокус совсем, а кнопка, на которой он стоял, может исчезнуть: место его помнится и тогда
let last: HTMLElement | null = null
let place = 0
document.addEventListener(
  'keydown',
  (evt) => {
    keys = true
    // Удержанный Enter нажимает кнопку один раз: иначе он открыл бы вопрос «точно?» и сам же на него ответил
    if (evt.repeat && evt.key === 'Enter' && evt.target instanceof HTMLButtonElement) evt.preventDefault()
  },
  true
)
document.addEventListener('pointerdown', () => (keys = false), true)
// Правая кнопка мыши на кнопке или строке списка только открывает меню: курсор остаётся там, где набирают текст
document.addEventListener('mousedown', (evt) => evt.button === 2 && evt.target instanceof Element && evt.target.closest('button') !== null && evt.preventDefault(), true)
document.addEventListener('focusin', (evt) => {
  if (!(evt.target instanceof HTMLElement)) return
  last = evt.target
  const top = upper()
  if (top !== undefined && top.box.contains(last)) place = Math.max(0, stopsIn(top.box).indexOf(last))
})

// Последней нажимали клавишу: меню, открытое ею, сразу выделяет первый пункт
export const byKeys = () => keys

// Перевести фокус на el. scroll — прокрутить к нему, если его не видно
export function moveFocus(el: HTMLElement, scroll = false) {
  if (!el.dispatchEvent(new CustomEvent(REFOCUS, { cancelable: true }))) return
  // focusVisible уже есть в браузере, а в описаниях TypeScript его пока нет
  el.focus({ preventScroll: !scroll, focusVisible: keys } as FocusOptions)
}

function whence(): HTMLElement[] {
  const now = document.activeElement
  const at = now instanceof HTMLElement && now !== document.body ? now : last
  if (at === null) return []
  const under = [...open].reverse().find(({ box }) => box.contains(at))
  return [at, ...(under === undefined ? [] : under.from)]
}

// Слой закрыт, и его уже нет на странице: фокус идёт туда, откуда пришёл. Под ним ещё одно окно — не дальше этого окна
function giveBack({ from }: Layer) {
  const now = document.activeElement
  // Фокус уже ушёл сам: курсор поставили в поле ввода или вместо этого окна открылось другое
  if (now !== null && now !== document.body) return
  const top = upper()
  const back = from.find((el) => ready(el) && (top === undefined || top.box.contains(el))) ?? top?.box
  if (back === undefined) return
  // В переписке выделен текст: курсор, поставленный в поле ввода, снял бы выделение, а его хотят скопировать
  const chosen = document.getSelection()
  if (back.matches(FIELDS) && chosen !== null && !chosen.isCollapsed && !back.contains(chosen.anchorNode)) return
  moveFocus(back)
}

// Следующая (back — предыдущая) остановка по Tab внутри слоя, по кругу. Звонок стоит поверх всего, и ответить на него
// можно, что бы ни было открыто: его кнопки идут следом за кнопками слоя
export function step(box: HTMLElement, back: boolean) {
  const own = stopsIn(box)
  const calls = [...document.querySelectorAll<HTMLElement>('[data-layer="call"]')].flatMap(stopsIn)
  const all = [...own, ...calls]
  if (all.length === 0) return
  const now = document.activeElement
  let to = all.findIndex((el) => el === now)
  if (to >= 0) to += back ? -1 : 1
  else {
    // Фокус на самом слое — идём с начала. Кнопки, на которой он стоял, уже нет или она выключена — с её места
    if (now !== null && now !== document.body) to = own.filter((el) => (now.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0).length
    else to = Math.min(place, all.length)
    if (back) to -= 1
  }
  const next = all[(to + all.length) % all.length]
  moveFocus(next, true)
  if (next instanceof HTMLInputElement) next.select()
}

// Слой открыт, пока открыт компонент. onKey — клавиши, которые слой понимает сам: true — разобрался.
// Фокус встаёт на то, что просит его само (autoFocus: поле ввода, а в вопросе «точно?» — «Отмена»), иначе на сам слой:
// у него должен быть tabIndex
export function useLayer(box: RefObject<HTMLElement | null>, onClose: () => void, onKey?: (evt: KeyboardEvent, box: HTMLElement) => boolean) {
  const [from] = useState(whence)
  const latest = useRef({ onClose, onKey })
  latest.current = { onClose, onKey }
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return
    const me: Layer = { box: el, from }
    open.push(me)
    const press = (evt: KeyboardEvent) => {
      if (upper() !== me || evt.defaultPrevented || evt.isComposing) return
      if (evt.key === 'Escape') {
        // Нажатие уже потрачено: запись голосового под окном его не увидит и не отменится
        evt.preventDefault()
        latest.current.onClose()
      } else if (latest.current.onKey?.(evt, el) === true) evt.preventDefault()
      else if (evt.key === 'Tab') {
        evt.preventDefault()
        step(el, evt.shiftKey)
      }
    }
    document.addEventListener('keydown', press)
    if (!el.contains(document.activeElement)) moveFocus(el)
    return () => {
      document.removeEventListener('keydown', press)
      open.splice(open.indexOf(me), 1)
      // Не сразу: сначала слой должен уйти со страницы, а окно, которое открылось вместо него, — взять фокус
      queueMicrotask(() => giveBack(me))
    }
  }, [box, from])
}
