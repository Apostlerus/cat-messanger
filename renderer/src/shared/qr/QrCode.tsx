import { useMemo } from 'react'
import { t } from '@/shared/lang'
import { qrModules, qrPath } from './encode'
import s from './QrCode.module.css'

// Белая рамка вокруг кода в клетках: по правилам QR не меньше четырёх, иначе камера не находит края
const MARGIN = 4

// QR-код строки: чёрный на белом в любой теме, клетки без сглаживания
export function QrCode({ text, size = 280 }: { text: string; size?: number }) {
  const rows = useMemo(() => qrModules(text), [text])
  const side = rows.length + MARGIN * 2
  return (
    <svg
      className={s.code}
      width={size}
      height={size}
      viewBox={`0 0 ${side} ${side}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t('QR-код')}
      data-testid="qr-code"
      data-modules={rows.length}
      data-text={text}
    >
      <rect className={s.paper} width={side} height={side} />
      <path className={s.ink} d={qrPath(rows, MARGIN)} />
    </svg>
  )
}
