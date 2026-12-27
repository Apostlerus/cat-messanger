import qrcode from 'qrcode-generator'

// Адрес, приглашение, запрос и ответ на подключение — строчные латинские буквы и цифры (z32).
// Заглавными они помещаются в «буквенно-цифровой» режим QR: код выходит заметно мельче и легче читается камерой.
// При чтении такие строки снова делают строчными (restoreQr)
const PLAIN = /^[a-z0-9]+$/

// Строка из прочитанного кода в прежнем виде
export function restoreQr(text: string): string {
  const trimmed = text.trim()
  return /^[A-Z0-9]+$/.test(trimmed) ? trimmed.toLowerCase() : trimmed
}

// Белая рамка вокруг кода в клетках: по правилам QR не меньше четырёх, иначе камера не находит края
export const MARGIN = 4

// Клетки QR-кода по строкам: true — тёмная. Запас на повреждение — средний (M): код читается и с бликом на экране
export function qrModules(text: string): boolean[][] {
  const code = qrcode(0, 'M')
  if (PLAIN.test(text)) code.addData(text.toUpperCase(), 'Alphanumeric')
  // Остальное — как есть, байтами. Строки Kot другими не бывают, это на всякий случай
  else code.addData(text, 'Byte')
  code.make()
  const count = code.getModuleCount()
  const rows: boolean[][] = []
  for (let row = 0; row < count; row++) {
    const line: boolean[] = []
    for (let col = 0; col < count; col++) line.push(code.isDark(row, col))
    rows.push(line)
  }
  return rows
}

// Тёмные клетки одним контуром для <path>: по прямоугольнику на каждый отрезок подряд идущих тёмных клеток в строке
export function qrPath(rows: boolean[][], margin: number): string {
  let d = ''
  rows.forEach((line, row) => {
    let start = -1
    for (let col = 0; col <= line.length; col++) {
      const dark = col < line.length && line[col]
      if (dark && start < 0) start = col
      if (!dark && start >= 0) {
        d += `M${start + margin} ${row + margin}h${col - start}v1h${start - col}z`
        start = -1
      }
    }
  })
  return d
}
