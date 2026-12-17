import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { COLORS, ERASER_SCALE, SIZES, type BrushSize } from '../config/palette'
import { blank, compose, drawLayer, drawStroke, sizeOf, START_SHEET, toFile, visible, type Action, type Stroke, type Tool } from '../lib/sheet'

// Рисунок в окне рисования: что нарисовано, чем рисуют сейчас, отменить и вернуть.
// base — картинка под рисунком (уже открытая) или null — чистый лист
export function useDrawing(base: HTMLImageElement | null) {
  const size = useMemo(() => sizeOf(base), [base])
  // Толщина растёт вместе с картинкой: на снимке 4000 точек штрих листа в 1280 был бы ниткой
  const scale = Math.max(size.width, size.height) / 1280
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLCanvasElement | null>(null)
  const current = useRef<Stroke | null>(null)

  // Сделанное и отменённое: «Вернуть» берёт из отменённого, новое действие его забывает
  const [history, setHistory] = useState<{ done: Action[]; undone: Action[] }>({ done: [], undone: [] })
  const actions = history.done
  const [tool, setTool] = useState<Tool>('brush')
  const [color, setColor] = useState(COLORS[3].color)
  const [brush, setBrush] = useState<BrushSize['id']>('m')
  // Свой цвет, выбранный последним: кружок с радужной рамкой показывает его
  const [own, setOwn] = useState('#ff4fa3')

  const shown = useMemo(() => visible(actions), [actions])

  if (layer.current === null || layer.current.width !== size.width || layer.current.height !== size.height) {
    layer.current = blank(size.width, size.height)
  }

  const paint = useCallback(() => {
    if (canvas.current !== null && layer.current !== null) compose(canvas.current, base, shown.sheet, layer.current)
  }, [base, shown.sheet])

  // После любого действия слой собирается заново из списка
  useEffect(() => {
    if (layer.current === null) return
    drawLayer(layer.current, shown.strokes)
    paint()
  }, [shown.strokes, paint])

  const push = (action: Action) => setHistory((was) => ({ done: [...was.done, action], undone: [] }))

  const at = (evt: PointerEvent<HTMLCanvasElement>) => {
    const box = evt.currentTarget.getBoundingClientRect()
    return [
      Math.round(((evt.clientX - box.left) * size.width) / Math.max(1, box.width)),
      Math.round(((evt.clientY - box.top) * size.height) / Math.max(1, box.height))
    ]
  }

  const widthNow = () => (SIZES.find((one) => one.id === brush) || SIZES[1]).width * scale * (tool === 'eraser' ? ERASER_SCALE : 1)

  const onPointerDown = (evt: PointerEvent<HTMLCanvasElement>) => {
    if (evt.button !== 0 || current.current !== null) return
    evt.preventDefault()
    try {
      evt.currentTarget.setPointerCapture(evt.pointerId)
    } catch {
      // Указатель уже ушёл: штрих всё равно начнётся
    }
    current.current = { tool, color, width: widthNow(), points: at(evt) }
    const ctx = layer.current === null ? null : layer.current.getContext('2d')
    if (ctx !== null) drawStroke(ctx, current.current)
    paint()
  }

  const onPointerMove = (evt: PointerEvent<HTMLCanvasElement>) => {
    const stroke = current.current
    if (stroke === null) return
    const [x, y] = at(evt)
    const n = stroke.points.length
    if (stroke.points[n - 2] === x && stroke.points[n - 1] === y) return
    stroke.points.push(x, y)
    const ctx = layer.current === null ? null : layer.current.getContext('2d')
    if (ctx !== null) drawStroke(ctx, stroke, stroke.points.length / 2 - 1)
    paint()
  }

  const onPointerUp = () => {
    const stroke = current.current
    if (stroke === null) return
    current.current = null
    push({ kind: 'stroke', stroke })
  }

  const undo = useCallback(
    () =>
      setHistory((was) =>
        was.done.length === 0 ? was : { done: was.done.slice(0, -1), undone: [...was.undone, was.done[was.done.length - 1]] }
      ),
    []
  )

  const redo = useCallback(
    () =>
      setHistory((was) =>
        was.undone.length === 0 ? was : { done: [...was.done, was.undone[was.undone.length - 1]], undone: was.undone.slice(0, -1) }
      ),
    []
  )

  // Есть что отправить: на картинке — хоть один штрих, на листе — штрих или свой цвет листа
  const drawn = shown.strokes.length > 0 || (base === null && shown.sheet !== START_SHEET)

  return {
    canvas,
    size,
    actions,
    undone: history.undone,
    tool,
    setTool,
    color,
    // Выбрать цвет: заодно включается кисть, ластиком цвет не нужен
    pickColor: (next: string) => {
      setColor(next)
      setTool('brush')
    },
    own,
    pickOwn: (next: string) => {
      setOwn(next)
      setColor(next)
      setTool('brush')
    },
    brush,
    setBrush,
    strokes: shown.strokes.length,
    sheet: shown.sheet,
    drawn,
    undo,
    redo,
    fill: () => push({ kind: 'fill', color }),
    clear: () => drawn && push({ kind: 'clear' }),
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onLostPointerCapture: onPointerUp },
    toFile: () => toFile(base, shown.sheet, layer.current === null ? blank(size.width, size.height) : layer.current)
  }
}
