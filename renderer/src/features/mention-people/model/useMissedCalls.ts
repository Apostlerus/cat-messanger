import { useEffect, useRef, useState } from 'react'

// Через сколько миллисекунд после «Показать» лента уже стоит на месте
const SETTLED = 800

// Кого звали, пока чат был закрыт. Открытый чат стоит внизу и сразу считается прочитанным, а звали человека, может быть,
// выше. Здесь остаются места таких сообщений, которых на экране при открытии не видно, от раннего к позднему.
//   calls    места непрочитанных сообщений, которые звали человека, когда чат открыли
//   ready    лента уже на экране
//   visible  видно ли сообщение с таким местом
export function useMissedCalls(calls: number[], ready: boolean, visible: (pos: number) => boolean) {
  // Дальше человек видит приходящее сам: список берётся один раз
  const [left, setLeft] = useState(calls)
  const [checked, setChecked] = useState(false)
  const look = useRef(visible)
  look.current = visible

  useEffect(() => {
    if (!ready || checked) return
    setLeft((list) => list.filter((pos) => !look.current(pos)))
    setChecked(true)
  }, [ready, checked])

  // Рядом с показанным бывают и следующие: они уже на экране, вести к ним незачем
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  return {
    // До проверки не показываем: иначе полоса мелькнула бы над тем, что и так видно
    left: checked ? left : [],
    // Самое раннее показали
    next: () => {
      setLeft((list) => list.slice(1))
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setLeft((list) => list.filter((pos) => !look.current(pos))), SETTLED)
    },
    clear: () => setLeft([])
  }
}
