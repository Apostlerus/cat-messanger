import { filesRequest } from '@/shared/api'
import { MARGIN, qrModules, qrPath } from './encode'

// Клетка кода в точках: такая же у картинки, которую отправляет телефон (Qr.kt)
const CELL = 12

// QR-код картинкой — в буфер обмена. На том конце «Сканировать QR» прочитает его и с картинки
export async function copyQr(text: string) {
  const rows = qrModules(text)
  const side = (rows.length + MARGIN * 2) * CELL
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const g = canvas.getContext('2d')!
  g.fillStyle = 'white'
  g.fillRect(0, 0, side, side)
  g.scale(CELL, CELL)
  g.fillStyle = 'black'
  g.fill(new Path2D(qrPath(rows, MARGIN)))
  const png = canvas.toDataURL('image/png')
  await filesRequest<null>('copyPicture', { data: png.slice(png.indexOf(',') + 1) })
}
