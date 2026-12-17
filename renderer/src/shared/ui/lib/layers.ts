import { useEffect, useRef } from 'react'

// Открытые окна и панели по порядку: последнее — верхнее. Esc закрывает только его,
// чтобы окно поверх окна (например, «Сканировать QR» поверх «Нового чата») не закрывало оба сразу
const open: symbol[] = []

export function useEscape(onClose: () => void) {
  const latest = useRef(onClose)
  latest.current = onClose
  useEffect(() => {
    const me = Symbol('слой')
    open.push(me)
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape' && open[open.length - 1] === me) latest.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      open.splice(open.indexOf(me), 1)
    }
  }, [])
}
