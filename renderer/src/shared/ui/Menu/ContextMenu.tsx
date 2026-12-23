import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import s from './ContextMenu.module.css'

// Отступ меню от краёв окна
const EDGE = 8

interface ContextMenuProps extends HTMLAttributes<HTMLDivElement> {
  // Где открыть: точка в окне, обычно место нажатия. Меню не выходит за края окна
  x: number
  y: number
  onClose: () => void
  children: ReactNode
}

// Меню у места нажатия. Закрывается нажатием мимо него, клавишей Esc, прокруткой колёсиком и сменой размеров окна.
// Прокрутка, которую делает сама страница (лента докручивается до нового сообщения), меню не закрывает
// Пункты — MenuItem; над ними может стоять строка плиток (TileButton)
export function ContextMenu({ x, y, onClose, className, style, children, ...rest }: ContextMenuProps) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  // Сначала меню ставится невидимым, чтобы узнать его размер, потом — так, чтобы оно поместилось
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return
    const { width, height } = el.getBoundingClientRect()
    const left = Math.max(EDGE, Math.min(x, window.innerWidth - width - EDGE))
    const top = y + height > window.innerHeight - EDGE ? Math.max(EDGE, y - height) : y
    setAt({ left, top })
    // Открытое меню может подрасти: например, снизу появляется строка с ошибкой. Тогда оно сдвигается ровно настолько,
    // чтобы поместиться, а не прыгает на другую сторону от места нажатия
    const watch = new ResizeObserver(() =>
      setAt((was) => {
        if (was === null) return was
        const next = {
          left: Math.max(EDGE, Math.min(was.left, window.innerWidth - el.offsetWidth - EDGE)),
          top: Math.max(EDGE, Math.min(was.top, window.innerHeight - el.offsetHeight - EDGE))
        }
        return next.left === was.left && next.top === was.top ? was : next
      })
    )
    watch.observe(el)
    return () => watch.disconnect()
  }, [x, y])

  useEffect(() => {
    const onDown = (evt: MouseEvent) => {
      const el = box.current
      if (el !== null && evt.target instanceof Node && !el.contains(evt.target)) onClose()
    }
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') onClose()
    }
    const onWheel = (evt: WheelEvent) => {
      const el = box.current
      if (el !== null && evt.target instanceof Node && el.contains(evt.target)) return
      onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('wheel', onWheel, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('wheel', onWheel, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  return (
    <div
      ref={box}
      role="menu"
      className={cx(s.menu, className)}
      style={{ left: at === null ? x : at.left, top: at === null ? y : at.top, visibility: at === null ? 'hidden' : 'visible', ...style }}
      onContextMenu={(evt) => evt.preventDefault()}
      {...rest}
    >
      {children}
    </div>
  )
}

// Строка плиток в меню: например, реакции над пунктами
export function MenuTiles({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(s.tiles, className)} {...rest} />
}
