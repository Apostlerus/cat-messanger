import { useLayoutEffect, useRef, type RefObject } from 'react'

// Вставка в поле ввода туда, где стоит курсор. Возвращает функцию: она ставит кусок текста на место курсора,
// заменяя выделенное, и оставляет поле в работе
export function useInsertAtCaret(input: RefObject<HTMLTextAreaElement | null>, text: string, setText: (value: string) => void) {
  // Куда поставить курсор после вставки
  const caret = useRef<number | null>(null)

  // После вставки курсор стоит сразу за вставленным, и поле остаётся в работе
  useLayoutEffect(() => {
    const el = input.current
    if (el === null || caret.current === null) return
    el.focus()
    el.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [input, text])

  return (piece: string) => {
    const el = input.current
    const value = el === null ? text : el.value
    const start = el === null ? value.length : el.selectionStart
    const end = el === null ? value.length : el.selectionEnd
    caret.current = start + piece.length
    setText(value.slice(0, start) + piece + value.slice(end))
  }
}
