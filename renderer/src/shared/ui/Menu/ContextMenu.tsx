import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { byKeys, moveFocus, useLayer } from '../lib/layers'
import { InMenu } from './inMenu'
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

// Пункты меню по строкам. Плитки стоят в одной строке: вниз и вверх её проходят за один шаг, а по ней самой ходят ← и →
function rowsOf(box: HTMLElement): HTMLElement[][] {
  const rows: HTMLElement[][] = []
  let tiles: Element | null = null
  for (const el of box.querySelectorAll<HTMLElement>('button:not(:disabled)')) {
    const own = el.closest('[data-tiles]')
    if (own !== null && own === tiles) rows[rows.length - 1].push(el)
    else rows.push([el])
    tiles = own
  }
  return rows
}

// Клавиши меню: ↑ и ↓ по пунктам, ← и → по плиткам, Home и End — к первому и последнему, Tab — к следующему подряд.
// Всё по кругу. Enter и пробел нажимают пункт сами: это кнопка
function walk(evt: KeyboardEvent, box: HTMLElement): boolean {
  if (evt.ctrlKey || evt.altKey || evt.metaKey) return false
  const rows = rowsOf(box)
  if (rows.length === 0) return false
  const row = rows.findIndex((one) => one.some((el) => el === document.activeElement))
  const line = row < 0 ? [] : rows[row]
  const around = (list: HTMLElement[], by: number) => list[(list.findIndex((el) => el === document.activeElement) + by + list.length) % list.length]
  let to: HTMLElement | null = null
  if (evt.key === 'ArrowDown') to = rows[(row + 1) % rows.length][0]
  else if (evt.key === 'ArrowUp') to = rows[(row <= 0 ? rows.length : row) - 1][0]
  else if (evt.key === 'Home') to = rows[0][0]
  else if (evt.key === 'End') to = rows[rows.length - 1][0]
  else if (evt.key === 'ArrowRight' && line.length > 1) to = around(line, 1)
  else if (evt.key === 'ArrowLeft' && line.length > 1) to = around(line, -1)
  else if (evt.key === 'Tab') to = row < 0 ? (evt.shiftKey ? rows[rows.length - 1][0] : rows[0][0]) : around(rows.flat(), evt.shiftKey ? -1 : 1)
  if (to === null) return false
  moveFocus(to, true)
  return true
}

// Меню у места нажатия. Закрывается нажатием мимо него, клавишей Esc, прокруткой колёсиком и сменой размеров окна.
// Прокрутка, которую делает сама страница (лента докручивается до нового сообщения), меню не закрывает.
// Пункты — MenuItem; над ними может стоять строка плиток (TileButton). По ним ходят стрелками (walk). Меню, открытое
// клавишей, сразу выделяет пункт: первый, а где выбирают одно из нескольких — выбранный
export function ContextMenu({ x, y, onClose, className, style, children, ...rest }: ContextMenuProps) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  useLayer(box, onClose, walk)
  useLayoutEffect(() => {
    const el = box.current
    if (el === null || !byKeys()) return
    const to = el.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]') ?? rowsOf(el)[0]?.[0]
    if (to !== undefined) moveFocus(to)
  }, [])

  // Сначала меню ставится прозрачным, чтобы узнать его размер, потом — так, чтобы оно поместилось. Спрятать его совсем
  // нельзя: на спрятанном не удержался бы фокус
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
    const onWheel = (evt: WheelEvent) => {
      const el = box.current
      if (el !== null && evt.target instanceof Node && el.contains(evt.target)) return
      onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('wheel', onWheel, true)
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('wheel', onWheel, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  return (
    <div
      ref={box}
      role="menu"
      tabIndex={-1}
      className={cx(s.menu, className)}
      style={{ left: at === null ? x : at.left, top: at === null ? y : at.top, opacity: at === null ? 0 : undefined, ...style }}
      onContextMenu={(evt) => evt.preventDefault()}
      {...rest}
    >
      <InMenu value={true}>{children}</InMenu>
    </div>
  )
}

// Строка плиток в меню: например, реакции над пунктами
export function MenuTiles({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div data-tiles="" role="group" className={cx(s.tiles, className)} {...rest} />
}
