import { useCallback, useEffect, useState, type RefObject } from 'react'

// Видео во весь монитор: прочесть мелкий текст на чужом экране. Выход — та же кнопка или Esc.
// Ушло видео со страницы — полноэкранный режим кончается вместе с ним
export function useFullscreen(target: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false)

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === target.current)
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape' && document.fullscreenElement !== null) document.exitFullscreen().catch(() => {})
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      document.removeEventListener('keydown', onKey)
      if (document.fullscreenElement !== null) document.exitFullscreen().catch(() => {})
    }
  }, [target])

  const toggle = useCallback(() => {
    if (document.fullscreenElement !== null) document.exitFullscreen().catch(() => {})
    else if (target.current !== null) target.current.requestFullscreen().catch(() => {})
  }, [target])

  return { full, toggle }
}
