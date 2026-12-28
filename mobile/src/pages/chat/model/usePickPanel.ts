import { useEffect, useRef, useState, type RefObject } from 'react'
import { Keyboard, useWindowDimensions } from 'react-native'
import { type EmojiFieldHandle } from '~/shared/emoji'

// Рост клавиатуры, какой она была в последний раз. Стоя и на боку он разный, запоминается, пока открыт Kot
const known = { upright: 0, sideways: 0 }
// Ниже этого — не сама клавиатура, а полоска над внешней: по ней панель не меряют
const TOY = 180
// Пока клавиатуру не открывали, рост панели свой. Телефон на боку низкий: над ней нужны поле ввода и хоть немного ленты
const usual = (height: number) => Math.min(324, Math.round(height * 0.5))
// За столько клавиатура успевает выехать и накрыть панель
const SLIDE = 350
// А если за столько не выехала — её и не будет: набирают на внешней
const LATE = 700

type Phase = 'closed' | 'open' | 'leaving'

// Панель смайликов и клавиатура сменяют друг друга на одном месте, а поле ввода над ними не двигается. Для этого панель
// ростом с клавиатуру: встаёт под неё, пока та ещё на экране, и убирается, когда та её уже накрыла
export function usePickPanel(input: RefObject<EmojiFieldHandle | null>) {
  const { width, height } = useWindowDimensions()
  const way = width > height ? 'sideways' : 'upright'
  const [phase, setPhase] = useState<Phase>('closed')
  // Перерисовать под новый рост клавиатуры
  const [, setTall] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const opened = useRef(0)
  const closeAfter = (ms: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setPhase('closed'), ms)
  }

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      known[way] = endCoordinates.height
      setTall(endCoordinates.height)
      // Панель открыли, пока клавиатура ещё выезжала: её уже отослали обратно
      if (performance.now() - opened.current < SLIDE) return
      setPhase((now) => (now === 'closed' ? now : 'leaving'))
      closeAfter(SLIDE)
    })
    return () => {
      sub.remove()
      clearTimeout(timer.current)
    }
  }, [way])

  // Клавиатура уезжает, когда панель уже построена: уехала бы раньше — на её месте мелькала бы пустота
  useEffect(() => {
    if (phase !== 'open') return
    opened.current = performance.now()
    input.current?.hideKeyboard()
  }, [phase, input])

  // Коснулись поля или попросили клавиатуру: панель ждёт под ней
  const leave = () => {
    if (phase !== 'open') return
    setPhase('leaving')
    closeAfter(LATE)
  }
  return {
    // Стоит ли панель на экране: место внизу держит она, а не клавиатура
    shown: phase !== 'closed',
    // Набирают ли сейчас с неё
    open: phase === 'open',
    height: known[way] > TOY ? known[way] : usual(height),
    leave,
    close: () => {
      clearTimeout(timer.current)
      setPhase('closed')
    },
    toggle: () => {
      if (phase === 'open') {
        leave()
        input.current?.focus()
      } else {
        clearTimeout(timer.current)
        setPhase('open')
      }
    }
  }
}
