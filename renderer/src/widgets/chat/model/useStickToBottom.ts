import { useEffect, useLayoutEffect, useRef } from 'react'

// Ближе этого к низу лента считается стоящей внизу, в точках
const NEAR = 80

// Лента, которая держится низа. Новые сообщения прокручивают её вниз, только если человек и так был внизу:
// читающего старое не дёргаем.
//
// content — то, при смене чего лента перерисовывается (показанные сообщения)
export function useStickToBottom(content: unknown) {
  const scroller = useRef<HTMLDivElement>(null)
  // Держаться ли низа ленты при новых сообщениях
  const stick = useRef(true)

  useLayoutEffect(() => {
    const el = scroller.current
    if (el !== null && stick.current) el.scrollTop = el.scrollHeight
  }, [content])

  // Лента сжалась: выросло поле ввода или окно стало ниже. Или выросло само сообщение: в «Сохранённых» показали
  // пароль. Стоявшая внизу остаётся внизу, иначе последние сообщения ушли бы под поле
  // Первое уведомление наблюдателя приходит сразу, без всякой смены размера: его пропускаем по высоте
  useEffect(() => {
    const el = scroller.current
    if (el === null) return
    let height = el.clientHeight
    let full = el.scrollHeight
    const observer = new ResizeObserver(() => {
      if (el.clientHeight === height && el.scrollHeight === full) return
      height = el.clientHeight
      full = el.scrollHeight
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    if (el.firstElementChild !== null) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [])

  // Зовут при прокрутке. Отвечает, стоит ли лента теперь внизу
  const update = () => {
    const el = scroller.current
    if (el === null) return stick.current
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR
    return stick.current
  }

  return { scroller, stick, update }
}
