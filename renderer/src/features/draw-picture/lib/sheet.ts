// Рисунок: лист (или картинка) и штрихи поверх. Штрихи лежат отдельным слоем, поэтому ластик стирает
// только нарисованное, а картинку и цвет листа не трогает. Всё, что сделано, — список действий:
// по нему рисунок собирается заново после «Отменить» и «Вернуть»

import { t } from '@/shared/lang'

export type Tool = 'brush' | 'eraser'

export interface Stroke {
  tool: Tool
  color: string
  width: number
  // x, y, x, y… в точках листа
  points: number[]
}

export type Action = { kind: 'stroke'; stroke: Stroke } | { kind: 'fill'; color: string } | { kind: 'clear' }

// Чистый лист: 4 к 3, крупнее не нужно, а мельче на большом экране видно лесенку
export const SHEET = { width: 1280, height: 960 }
export const START_SHEET = '#ffffff'
// Картинку под рисунком больше этого по длинной стороне уменьшаем: столько же оставляет и отправка картинки
export const MAX_SIDE = 2048

// Что видно после всех действий: штрихи после последнего «Очистить» и цвет листа
export function visible(actions: Action[]): { strokes: Stroke[]; sheet: string } {
  let strokes: Stroke[] = []
  let sheet = START_SHEET
  for (const action of actions) {
    if (action.kind === 'stroke') strokes.push(action.stroke)
    else if (action.kind === 'fill') sheet = action.color
    else {
      strokes = []
      sheet = START_SHEET
    }
  }
  return { strokes, sheet }
}

// Штрих на слое, начиная с точки from (её номер, не индекс в points). Соседние точки соединяются
// отрезками с круглыми концами, одна точка — кружок
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, from = 0) {
  const points = stroke.points
  ctx.save()
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over'
  ctx.strokeStyle = stroke.tool === 'eraser' ? '#000000' : stroke.color
  ctx.fillStyle = ctx.strokeStyle
  ctx.lineWidth = stroke.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (points.length === 2) {
    ctx.beginPath()
    ctx.arc(points[0], points[1], stroke.width / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    const start = Math.max(0, from - 1) * 2
    ctx.beginPath()
    ctx.moveTo(points[start], points[start + 1])
    for (let i = start + 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
    ctx.stroke()
  }
  ctx.restore()
}

// Слой штрихов заново, по списку действий
export function drawLayer(layer: HTMLCanvasElement, strokes: Stroke[]) {
  const ctx = layer.getContext('2d')
  if (ctx === null) return
  ctx.clearRect(0, 0, layer.width, layer.height)
  for (const stroke of strokes) drawStroke(ctx, stroke)
}

// Что видит человек и что уйдёт: картинка или цвет листа, сверху слой штрихов
export function compose(target: HTMLCanvasElement, base: HTMLImageElement | null, sheet: string, layer: HTMLCanvasElement) {
  const ctx = target.getContext('2d')
  if (ctx === null) return
  ctx.save()
  ctx.globalCompositeOperation = 'source-over'
  if (base === null) {
    ctx.fillStyle = sheet
    ctx.fillRect(0, 0, target.width, target.height)
  } else {
    ctx.clearRect(0, 0, target.width, target.height)
    ctx.drawImage(base, 0, 0, target.width, target.height)
  }
  ctx.drawImage(layer, 0, 0)
  ctx.restore()
}

// Размер рисунка: лист или картинка, уменьшенная до MAX_SIDE
export function sizeOf(base: HTMLImageElement | null): { width: number; height: number } {
  if (base === null) return SHEET
  const scale = Math.min(1, MAX_SIDE / Math.max(base.naturalWidth, base.naturalHeight))
  return { width: Math.max(1, Math.round(base.naturalWidth * scale)), height: Math.max(1, Math.round(base.naturalHeight * scale)) }
}

export const blank = (width: number, height: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

// Готовый рисунок файлом PNG: дальше он идёт тем же путём, что выбранная картинка
export async function toFile(base: HTMLImageElement | null, sheet: string, layer: HTMLCanvasElement): Promise<File> {
  const out = blank(layer.width, layer.height)
  compose(out, base, sheet, layer)
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'))
  if (blob === null) throw new Error(t('Рисунок не удалось сохранить'))
  return new File([blob], t('рисунок.png'), { type: 'image/png' })
}
